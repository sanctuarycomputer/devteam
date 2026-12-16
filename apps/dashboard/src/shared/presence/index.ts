// @ts-nocheck: the block is index.html's JS moved byte for byte, and strict TypeScript can't check its body without
// changing it. Its exported names are typed Loose where they are declared.
// page-parts@1 (kit-1759): who else is here, filled by kit-1764: dashboard-shell@6's presence client (with @8's small
// faces, @9's cursors and @10's quiet timer), which the dashboard and the hub share. It is index.html's devteam-shell-js
// from "the presence client" to the block's end, moved as is: its only changes are `export ` before each top-level
// declaration (`: Loose` on a const), PRESENCE_TABS as @7 wrote it (the app has no SUBPAGES until kit-1565 ports @11),
// its window `message` listener given as presence.hubWord too (bootTerminal() runs the messages kept from before it through it),
// and the four shell names it reads (escHtml, parseHead, headFor, shellPages) as bindings wirePresence sets once
// (each app's view does: threads-panel/wire.ts, hub-threads/presence.ts), because test/apps-page-seam.test.mjs loads this file alone: it imports nothing, and at
// import touches no DOM but the block's one `message` listener, as the page's block does where a window exists.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

// the shell's names the block reads; each starts as nothing, so a call before the wiring fails as a stub's does
let escHtml: Loose = undefined, parseHead: Loose = undefined, headFor: Loose = undefined, shellPages: Loose = undefined;
const WIRED = new Set(['escHtml', 'parseHead', 'headFor', 'shellPages']);
// each own key of w that names a binding sets it; any other key throws
export function wirePresence(w: { [k: string]: Loose }) {
  for (const k of Object.keys(w)) if (!WIRED.has(k)) throw new Error(`presence: ${k} is not a wire key`);
  if (Object.hasOwn(w, 'escHtml')) escHtml = w.escHtml;
  if (Object.hasOwn(w, 'parseHead')) parseHead = w.parseHead;
  if (Object.hasOwn(w, 'headFor')) headFor = w.headFor;
  if (Object.hasOwn(w, 'shellPages')) shellPages = w.shellPages;
}

/* presence-client start */
// ---- the presence client (dashboard-shell@6 §11, presence@1): who else is here ----
// a page's one tab key (presence@1 §5); its filters are never a tab
export const PRESENCE_TABS: Loose = { goals: 'gt', loop: 'lt', sensors: 'st', progress: 'pt' };
// h: and the first 16 hex of the SHA-256 of s's UTF-8 bytes, both by hand: synchronous, and an empty vm has no
// TextEncoder (a lone surrogate is U+FFFD, as TextEncoder and Buffer write it)
export const presenceHash: Loose = (() => {
  const K = [], H0 = [];
  for (let n = 2; K.length < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (H0.length < 8) H0.push((Math.sqrt(n) % 1) * 2 ** 32 >>> 0);
    K.push((Math.cbrt(n) % 1) * 2 ** 32 >>> 0);
  }
  const utf8 = (s) => {
    const out = [];
    for (const ch of s) {
      let c = ch.codePointAt(0);
      if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  };
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  return (s) => {
    const bytes = utf8(String(s ?? ''));
    const len = bytes.length;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const bits = len * 8;
    for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? Math.floor(bits / 2 ** (8 * i)) & 255 : (bits >>> (8 * i)) & 255);
    const h = H0.slice(), w = new Array(64);
    for (let j = 0; j < bytes.length; j += 64) {
      for (let i = 0; i < 64; i++) {
        w[i] = i < 16 ? ((bytes[j + 4 * i] << 24) | (bytes[j + 4 * i + 1] << 16) | (bytes[j + 4 * i + 2] << 8) | bytes[j + 4 * i + 3]) >>> 0
          : ((rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10)) + w[i - 7] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 16]) >>> 0;
      }
      let [a, b, c, d, e, f, g, k] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        [k, g, f, e, d, c, b, a] = [g, f, e, (d + t1) >>> 0, c, b, a, (t1 + t2) >>> 0];
      }
      [a, b, c, d, e, f, g, k].forEach((x, i) => { h[i] = (h[i] + x) >>> 0; });
    }
    return `h:${h.map((x) => x.toString(16).padStart(8, '0')).join('').slice(0, 16)}`;
  };
})();
// { page, tab, peek, art } from a head (presence@1 §5): a link head's page is its home; an artifact p is art
// <slug>@<ver>, any other p a peek (a file's without its view); each part as it is when in the set, else hashed.
// With no routes (the hub), all null
export function presenceAt(hash, routes) {
  const part = (v) => (typeof v !== 'string' || !v ? null : /^[A-Za-z0-9._:@/-]{1,120}$/.test(v) ? v : presenceHash(v));
  if (!routes) return { page: null, tab: null, peek: null, art: null };
  const h = parseHead(hash, routes);
  const page = h.link !== undefined ? h.home : h.page;
  const state = h.state || {};
  const p = typeof state.p === 'string' ? state.p : '';
  let peek = null, art = null;
  if (p.startsWith('artifact/')) {
    const m = /^artifact\/(main|wt\/[^/?]+|tree\/[^/?]+)\/([^/?]+)/.exec(p);
    if (m) art = `${m[2]}@${m[1]}`;
  } else if (p.startsWith('file?')) {
    const q = new URLSearchParams(p.slice(5));
    q.delete('view');
    peek = `file?${q}`;
  } else if (p) peek = p;
  return { page: part(page), tab: part(PRESENCE_TABS[page] ? state[PRESENCE_TABS[page]] : null), peek: part(peek), art: part(art) };
}
// An at in words, as text (the caller escapes it): "on <page title>" (titleOf(id), else the id; hub: "on the hub"),
// then " · <tab>", " · <peek>" (a hashed peek: "a file"), " · the artifact <slug>"
export function presenceWords(at, titleOf) {
  const a = at && typeof at === 'object' ? at : {};
  const s = (k) => (typeof a[k] === 'string' && a[k] ? a[k] : null);
  const out = [];
  if (s('page')) {
    let title = null;
    try { title = typeof titleOf === 'function' ? titleOf(s('page')) : null; } catch {}
    out.push(s('page') === 'hub' ? 'on the hub' : `on ${typeof title === 'string' && title ? title : s('page')}`);
  }
  if (s('tab')) out.push(s('tab'));
  if (s('peek')) out.push(s('peek').startsWith('h:') ? 'a file' : s('peek'));
  if (s('art')) out.push(`the artifact ${s('art').split('@')[0]}`);
  return out.join(' · ');
}
// Go there: an at as the shell's own head, through parseHead and headFor. p from art (artifact/<ver>/<slug>) when
// set, else from a peek that isn't hashed; a page routes.pages doesn't hold is p's kind's home (a peek kind only),
// else overview; the page's tab key, and the thread as t. A crafted at can only name a page or none. No routes: #overview
export function presenceGo(at, routes) {
  if (!routes) return '#overview';
  const a = at && typeof at === 'object' ? at : {};
  const s = (k) => (typeof a[k] === 'string' && a[k] ? a[k] : null);
  let p = null;
  if (s('art')) { const i = s('art').indexOf('@'); if (i > 0) p = `artifact/${s('art').slice(i + 1)}/${s('art').slice(0, i)}`; }
  else if (s('peek') && !s('peek').startsWith('h:')) p = s('peek');
  let page = s('page');
  if (!(routes.pages || []).includes(page)) {
    const h = p ? parseHead(p, routes) : null;
    page = h && h.legacy ? h.page : 'overview';
  }
  const q = new URLSearchParams();
  if (PRESENCE_TABS[page] && s('tab')) q.set(PRESENCE_TABS[page], s('tab'));
  if (p) q.set('p', p);
  if (s('thread') && !s('thread').startsWith('h:')) q.set('t', s('thread'));
  const qs = q.toString();
  return headFor(parseHead(`#${page}${qs ? `?${qs}` : ''}`, routes));
}
// The faces' HTML: each person in people but you (an id, or { id }), with a visible connection; ringed and first
// when one is on your spot (page, tab, peek and art equal), the rest dimmed; max faces, then +n; a label. A person
// or connection missing a field is skipped. presenceFaces.list gives the people drawn, in order, each { person,
// conn (the first visible), ringed }; presenceFaces.face one face's HTML (person, extra classes, attributes)
export const presenceFaces: Loose = (() => {
  const TONES = ['blue', 'green', 'amber', 'red', 'violet', 'teal', 'orange', 'pink'];
  const PARTS = ['page', 'tab', 'peek', 'art'];
  const same = (a, b) => PARTS.every((k) => (a[k] ?? null) === (b[k] ?? null));
  const initials = (name) => {
    const words = String(name).trim().split(/\s+/).filter(Boolean);
    const first = (w) => [...w][0] || '';
    const two = words.length > 1 ? first(words[0]) + first(words[1]) : [...(words[0] || '')].slice(0, 2).join('');
    return two.toUpperCase();
  };
  const tone = (id) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
    return TONES[h % TONES.length];
  };
  function list(people, { you = null, spot = null } = {}) {
    const me = typeof you === 'string' ? you : you && typeof you.id === 'string' ? you.id : null;
    const here = spot && typeof spot === 'object' ? spot : {};
    const ringed = [], away = [];
    for (const person of Array.isArray(people) ? people : []) {
      if (!person || typeof person !== 'object' || typeof person.id !== 'string' || !person.id || person.id === me || !Array.isArray(person.conns)) continue;
      const shown = person.conns.filter((c) => c && typeof c === 'object' && c.visible === true && c.at && typeof c.at === 'object');
      if (!shown.length) continue;
      const on = shown.find((c) => same(c.at, here));
      (on ? ringed : away).push({ person, conn: on || shown[0], ringed: !!on });
    }
    return [...ringed, ...away];
  }
  const nameOf = (person) => (typeof person.name === 'string' && person.name.trim() ? person.name : person.id);
  function face(person, cls = '', attrs = '') {
    const eye = person.level === 'view' ? '<span class="pres-lvl" title="View only"><i class="icon-eye" aria-hidden="true"></i></span>' : '';
    return `<span class="pres-face${cls ? ` ${cls}` : ''}"${attrs} style="--c: var(--${tone(person.id)}, var(--fg-2))">${escHtml(initials(nameOf(person)))}${eye}</span>`;
  }
  function faces(people, { you = null, spot = null, max = 4 } = {}) {
    const all = list(people, { you, spot });
    if (!all.length) return '';
    const n = Math.max(1, max | 0);
    const shown = all.length > n ? all.slice(0, n) : all;
    const ringed = all.filter((x) => x.ringed).length;
    // each opens a dialog: aria-expanded is set true on the open one's by the popover (closed when drawn)
    const pop = ' role="button" tabindex="0" aria-haspopup="dialog" aria-expanded="false"';
    const html = shown.map(({ person, ringed: r }) => face(person, r ? 'pres-ring' : 'pres-away', `${pop} data-face="${escHtml(person.id)}" aria-label="${escHtml(nameOf(person))}" title="${escHtml(nameOf(person))}"`));
    const more = all.length - shown.length;
    if (more > 0) html.push(`<span class="pres-more"${pop} aria-label="${more} more ${more === 1 ? 'person' : 'people'}">+${more}</span>`);
    html.push(`<span class="pres-lbl">${ringed ? `${ringed} here with you` : `${all.length} on this project`}</span>`);
    return html.join('');
  }
  // (@8) the people but you with a shown connection whose at passes test, in the server's order, each with the first
  // such connection; a test that throws passes nothing
  function where(people, { you = null, test = null } = {}) {
    const me = typeof you === 'string' ? you : you && typeof you.id === 'string' ? you.id : null;
    if (typeof test !== 'function') return [];
    const out = [];
    for (const person of Array.isArray(people) ? people : []) {
      if (!person || typeof person !== 'object' || typeof person.id !== 'string' || !person.id || person.id === me || !Array.isArray(person.conns)) continue;
      const conn = person.conns.find((c) => {
        if (!c || typeof c !== 'object' || c.visible !== true || !c.at || typeof c.at !== 'object') return false;
        try { return test(c.at) === true; } catch { return false; }
      });
      if (conn) out.push({ person, conn });
    }
    return out;
  }
  // (@8) a small stack's HTML from where's entries: three faces at most, then +n (data-more: the ids not shown); each a
  // role=button span, never a button (a stack sits in tabs, links and thread rows), tabindex -1 inside one; no eye,
  // a View person's name says it
  function small(entries, { inside = false } = {}) {
    const all = Array.isArray(entries) ? entries.filter((x) => x && x.person && typeof x.person.id === 'string' && x.person.id) : [];
    if (!all.length) return '';
    const pop = ` role="button" tabindex="${inside ? -1 : 0}" aria-haspopup="dialog" aria-expanded="false"`;
    const html = all.slice(0, 3).map(({ person }) => {
      const n = `${nameOf(person)}${person.level === 'view' ? ' · View only' : ''}`;
      return face({ ...person, level: null }, '', `${pop} data-face="${escHtml(person.id)}" aria-label="${escHtml(n)}" title="${escHtml(n)}"`);
    });
    const more = all.length - 3;
    if (more > 0) html.push(`<span class="pres-more"${pop} data-more="${escHtml(all.slice(3).map((x) => x.person.id).join(' '))}" aria-label="${more} more ${more === 1 ? 'person' : 'people'}">+${more}</span>`);
    return html.join('');
  }
  return Object.assign(faces, { list, face, nameOf, where, small, tone });
})();
// The one /presence socket of the page. Its message listener for the hub's hub-base and hub-visible is added when
// the block runs (a frame's post can come before load); everything else waits for start. Callbacks run inside the
// socket's own handlers, each caught. Reconnects after 1, 2, 4, 8, 16, then 30 s, 1 s again after a welcome;
// hidden 60 s, closed and parked until shown. Quiet 35 s (the server's 20 s ping and 15 s more: no message at all,
// the path dead with the socket still open), counted as closed at once and closed (@10).
export const presence: Loose = (() => {
  const KEYS = ['page', 'tab', 'peek', 'art', 'thread'];
  const S = {
    started: false, routes: null, Socket: null, framed: 'hub', ws: null, live: false, welcomed: 0, tries: 0, retry: null,
    parked: false, hiddenTimer: null, quiet: null, hereKey: null, parts: {}, you: null, people: [], hubOrigin: null, hubVisible: null,
    box: null, bar: null, mq: null, queued: false, drawn: null, pop: null,
  };
  // (@9) the cursors. Others': moves, each conn's last pointer; on, the conns on my spot; layers, each layer's place and
  // drawn cursors; own, the page's layer; queued, a drawing due. Mine: pt, where the mouse is; at, when it was last
  // read; timer, the next reading; sent, my last move as JSON; again, send it once more; spot, what here last said;
  // art, the artifact page code's send named; byPage, my last move was page code's. off and still: the media queries
  // for no cursors and no easing. started: cursors() ran
  const C = { moves: new Map(), layers: new Map(), spot: null, sent: null, art: null, pt: null, at: -Infinity, timer: null, queued: false, off: null, still: null, own: null, started: false, byPage: false, again: false, on: new Set() };
  const fns = { changed: [], live: [], drop: [], people: [], move: [], draw: [] };
  const call = (list, arg) => { for (const fn of list) { try { fn(arg); } catch {} } };
  const part = (v) => (typeof v !== 'string' || !v ? null : /^[A-Za-z0-9._:@/-]{1,120}$/.test(v) ? v : presenceHash(v));
  const spot = () => {
    const at = { ...presenceAt(S.routes ? location.hash : '', S.routes), thread: null };
    for (const k of KEYS) if (Object.hasOwn(S.parts, k)) at[k] = S.parts[k];
    if (C.art !== null) at.art = C.art;
    return at;
  };
  // seen, and framed (unless started 'shown') only once the hub at the kept hub-base origin said it shows the frame
  const shown = () => document.visibilityState === 'visible'
    && (S.framed === 'shown' || window.parent === window || (S.hubOrigin !== null && S.hubVisible === true));
  const send = (m) => {
    if (!S.ws || !S.live) return false;
    try { S.ws.send(JSON.stringify(m)); return true; } catch { return false; }
  };
  const here = (force = false) => {
    if (!S.live) return;
    const at = spot(), visible = shown();
    const key = JSON.stringify([at, visible]);
    if (!force && key === S.hereKey) return;
    if (send({ t: 'here', at, visible })) { S.hereKey = key; moved(at, visible); }
  };
  const retry = () => {
    const ms = Math.min(30000, 1000 * 2 ** Math.min(S.tries, 5));
    S.tries += 1;
    S.retry = setTimeout(() => { S.retry = null; connect(); }, ms);
  };
  const closed = (ws) => {
    if (S.ws !== ws) return;
    clearTimeout(S.quiet);
    S.quiet = null;
    const was = S.live;
    S.ws = null;
    S.live = false;
    S.hereKey = null;
    if (was) call(fns.drop);
    moved(null);
    later();
    if (!S.parked) retry();
  };
  const message = (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    if (m.t === 'welcome') {
      S.live = true;
      S.tries = 0;
      const y = m.you;
      S.you = y && typeof y === 'object' && typeof y.id === 'string' && typeof y.conn === 'string' ? { id: y.id, conn: y.conn } : null;
      here(true);
      call(fns.live, { again: S.welcomed++ > 0 });
      later();
    } else if (m.t === 'ping') send({ t: 'pong' });
    else if (m.t === 'changed') call(fns.changed);
    else if (m.t === 'people') {
      if (!Array.isArray(m.people)) return;
      S.people = m.people;
      keepMoves();
      call(fns.people, m.people);
      later();
    } else if (m.t === 'move') {
      heard(m);
      call(fns.move, m);
    }
  };
  // (@10) restarted by the socket's start and every message from the server; run out, the socket counts as closed
  // (live false, the drop callbacks, the backoff) without waiting on a close the dead path may never bring
  const hush = (ws) => {
    clearTimeout(S.quiet);
    S.quiet = setTimeout(() => {
      S.quiet = null;
      if (S.ws !== ws) return;
      closed(ws);
      try { ws.close(); } catch {}
    }, 35000);
  };
  function connect() {
    if (S.ws || S.parked || S.retry !== null || !S.Socket) return;
    let ws;
    try { ws = new S.Socket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/presence`); } catch { return void retry(); }
    S.ws = ws;
    hush(ws);
    ws.addEventListener('message', (e) => { if (S.ws === ws) { hush(ws); message(e.data); } });
    ws.addEventListener('close', () => closed(ws));
  }
  // visibility and at read again: a here if either changed; hidden, the 60 s park (counted from when it was
  // first seen hidden, so a hash change meanwhile doesn't restart it); shown, back
  function recheck() {
    if (!S.started) return;
    if (shown()) {
      clearTimeout(S.hiddenTimer);
      S.hiddenTimer = null;
      if (S.parked) { S.parked = false; connect(); }
      return void here();
    }
    here();
    if (S.hiddenTimer !== null || S.parked) return;
    S.hiddenTimer = setTimeout(() => {
      S.hiddenTimer = null;
      if (shown()) return;
      S.parked = true;
      clearTimeout(S.retry);
      S.retry = null;
      const ws = S.ws;
      closed(ws);
      if (ws) try { ws.close(); } catch {}
    }, 60000);
  }
  // ---- the faces in the page bar, their popover, the marks (dashboard-shell@6 §11); only where a page bar is ----
  const titleOf = (id) => { const pg = shellPages().find((x) => x.id === id); return pg ? pg.title : null; };
  const most = () => (S.mq && S.mq.matches ? 2 : 4);
  const who = () => presenceFaces.list(S.people, { you: S.you, spot: spot() });
  // at most one drawing per animation frame
  function later() {
    if (!S.box || S.queued) return;
    S.queued = true;
    const run = () => { S.queued = false; draw(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  }
  // a face by key ('+' the +n) in src, a small stack (@8), else in the bar; a stack the page has since taken out has
  // none, so the popover keeps its last place
  const faceOf = (key, src = null) => {
    const box = src || S.box;
    if (!box || (src && !src.isConnected)) return null;
    return key === '+' ? box.querySelector('.pres-more')
      : [...box.querySelectorAll('.pres-face[data-face]')].find((e) => e.getAttribute('data-face') === key) || null;
  };
  // never live yet: nothing; dropped after being live: the last faces, greyed, after Reconnecting, until a welcome
  function draw() {
    if (!S.box) return;
    const html = S.welcomed ? presenceFaces(S.people, { you: S.you, spot: spot(), max: most() }) : '';
    const stale = !S.live && html !== '';
    const out = `${stale ? '<span class="pres-conn">Reconnecting</span>' : ''}${html}`;
    S.box.classList.toggle('pres-stale', stale);
    if (out !== S.drawn) {
      const a = document.activeElement;
      const had = a && a !== S.box && S.box.contains(a) ? (a.classList.contains('pres-more') ? '+' : a.getAttribute('data-face')) : null;
      S.box.innerHTML = out;
      S.drawn = out;
      const back = had === null ? null : faceOf(had);
      if (back) back.focus();
    }
    // (@8) the page's small stacks, before the popover, which marks the face it was opened from
    call(fns.draw, { people: S.people, you: S.you, spot: spot(), live: S.live, ever: S.welcomed > 0 });
    popDraw();
  }
  function popClose(refocus = false) {
    if (!S.pop) return;
    const { el, key, src } = S.pop;
    S.pop = null;
    el.remove();
    const back = faceOf(key, src);
    if (back) back.setAttribute('aria-expanded', 'false');
    if (back && refocus) back.focus();
  }
  // a face's popover (key its id), or +n's (key '+'): who, their level, where in words and Go there; you last.
  // Opened by a key (keys true), focus goes into it: its first Go there, else the dialog itself. (@8) src: the small
  // stack it was opened from (null: the bar), ids: a small +n's people; the open one is kept only for the same three
  function popOpen(key, keys = false, src = null, ids = null) {
    if (!S.pop || S.pop.key !== key || S.pop.src !== src || String(S.pop.ids) !== String(ids)) {
      popClose();
      const el = document.createElement('div');
      el.className = 'pres-pop';
      el.setAttribute('role', 'dialog');
      el.setAttribute('tabindex', '-1');
      el.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('button[data-go]');
        const x = b ? who().find((w) => w.person.id === b.getAttribute('data-go')) : null;
        if (!x) return;
        const head = presenceGo(x.conn.at, S.routes);
        popClose();
        location.hash = head;
      });
      // focus moving to anything else in the page closes it (a click outside, focus on nothing, is the document's listener's)
      el.addEventListener('focusout', (e) => { if (S.pop && S.pop.el === el && e.relatedTarget && !el.contains(e.relatedTarget)) popClose(); });
      document.body.append(el);
      S.pop = { key, el, html: null, src, ids, top: null, left: null };
    }
    popDraw();
    if (keys && S.pop && S.pop.key === key) (S.pop.el.querySelector('button[data-go]') || S.pop.el).focus();
  }
  // redrawn on every drawing: new words in place, closed when its person (or everyone behind +n) has gone
  function popDraw() {
    if (!S.pop) return;
    const all = who();
    const rows = S.pop.ids ? all.filter((x) => S.pop.ids.includes(x.person.id))
      : S.pop.key === '+' ? all.slice(most()) : all.filter((x) => x.person.id === S.pop.key);
    if (!rows.length) return popClose();
    const row = ({ person, conn, ringed }) => `<div>${presenceFaces.face(person)}<div><b>${escHtml(presenceFaces.nameOf(person))}</b>`
      + `<span>${person.level === 'view' ? 'View only' : 'Full'}</span><span>${ringed ? 'Here with you' : escHtml(presenceWords(conn.at, titleOf))}</span></div>`
      + `${ringed ? '' : `<button type="button" data-go="${escHtml(person.id)}">Go there</button>`}</div>`;
    const html = `${rows.map(row).join('')}<div>You: ${escHtml(presenceWords(spot(), titleOf))}</div>`;
    const { el } = S.pop;
    if (html !== S.pop.html) {
      // focus inside kept: on the same person's Go there, else the dialog
      const a = document.activeElement;
      const kept = a && el.contains(a) ? (a === el ? '' : a.getAttribute('data-go') || '') : null;
      el.innerHTML = html;
      S.pop.html = html;
      if (kept !== null) ([...el.querySelectorAll('button[data-go]')].find((b) => kept && b.getAttribute('data-go') === kept) || el).focus();
    }
    el.setAttribute('aria-label', S.pop.key === '+' ? 'Others here' : presenceFaces.nameOf(rows[0].person));
    const at = faceOf(S.pop.key, S.pop.src);
    if (at) at.setAttribute('aria-expanded', 'true');
    const w = el.offsetWidth, vw = document.documentElement.clientWidth;
    // (@8) from a small face: under it (above it when it would pass the bottom); its last place while it is gone
    if (S.pop.src) {
      if (at) {
        const r = at.getBoundingClientRect(), h = el.offsetHeight, vh = document.documentElement.clientHeight;
        const top = r.bottom + 6 + h > vh - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6;
        S.pop.top = Math.round(top);
        S.pop.left = Math.round(Math.max(8, Math.min(vw - w - 8, r.right - w)));
      }
      if (S.pop.top !== null) { el.style.top = `${S.pop.top}px`; el.style.left = `${S.pop.left}px`; }
      return;
    }
    // under the bar, its right edge at its faceOf's, inside the viewport
    const r = (at || S.box).getBoundingClientRect();
    el.style.top = `${Math.round(S.bar.getBoundingClientRect().bottom + 6)}px`;
    el.style.left = `${Math.round(Math.max(8, Math.min(vw - w - 8, r.right - w)))}px`;
  }
  // the span in header.pagebar before .tt, and what opens and closes the popover
  function faces() {
    const bar = document.querySelector('header.pagebar');
    if (!bar) return;
    let box = bar.querySelector('[data-presence-faces]');
    if (!box) {
      box = document.createElement('span');
      box.className = 'pres-here';
      box.setAttribute('data-presence-faces', '');
      bar.insertBefore(box, bar.querySelector(':scope > .tt'));
    }
    Object.assign(S, { bar, box });
    const pick = (e) => {
      const t = e.target && e.target.closest ? e.target.closest('.pres-face[data-face], .pres-more') : null;
      return t && box.contains(t) ? (t.classList.contains('pres-more') ? '+' : t.getAttribute('data-face')) : null;
    };
    box.addEventListener('click', (e) => { const k = pick(e); if (k !== null) popOpen(k); });
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const k = pick(e);
      if (k === null) return;
      e.preventDefault();
      popOpen(k, true);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !S.pop) return;
      e.stopPropagation();
      popClose(true);
    }, true);
    document.addEventListener('click', (e) => { if (S.pop && !S.pop.el.contains(e.target) && pick(e) === null) popClose(); }, true);
    if (typeof matchMedia === 'function') {
      S.mq = matchMedia('(max-width: 700px)');
      if (S.mq && S.mq.addEventListener) S.mq.addEventListener('change', later);
    }
    window.addEventListener('resize', later);
  }
  // (@8) a small stack's face or +n (in a .pres-sm the page draws): a click, Enter or Space opens the popover at it and
  // reaches nothing else (the tab, link or thread row it sits in), focus moved into the popover, so an Escape there is
  // the block's even inside the Threads panel. Added after faces(), so its click-outside listener has run first
  function smallFaces() {
    const pick = (e) => (e.target && e.target.closest ? e.target.closest('.pres-sm .pres-face[data-face], .pres-sm .pres-more') : null);
    const open = (e) => {
      const t = pick(e);
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      const more = t.classList.contains('pres-more');
      const ids = more ? String(t.getAttribute('data-more') || '').split(' ').filter(Boolean) : null;
      popOpen(more ? '+' : t.getAttribute('data-face'), true, t.closest('.pres-sm'), ids);
    };
    document.addEventListener('click', open, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); }, true);
  }
  // data-presence, the anchors the cursors place by: each only if present and not already set
  function marks() {
    const mark = (el, v) => { if (el && el.getAttribute && el.getAttribute('data-presence') === null) el.setAttribute('data-presence', v); };
    mark(document.querySelector('main.page'), 'page');
    for (const s of document.querySelectorAll('section[data-page]')) mark(s, s.getAttribute('data-page'));
    mark(document.getElementById('drawer-body'), 'peek');
    mark(document.getElementById('av-stage'), 'viewer');
  }
  // ---- (@9) others' cursors, each on the thing it points at ----
  const bytes = (v) => { let n = 0; for (const c of v) { const u = c.codePointAt(0); n += u < 0x80 ? 1 : u < 0x800 ? 2 : u < 0x10000 ? 3 : 4; } return n; };
  const spotKey = (at) => JSON.stringify(['page', 'tab', 'peek', 'art'].map((k) => at[k] ?? null));
  const noCursors = () => !!(C.off && C.off.matches);
  // the page's part the cursors are read and placed in: main.page, else the page's main (the hub's own pages)
  const pageRoot = () => document.querySelector('main.page') || document.querySelector('main');
  // where this spot's anchors are: the open peek's body, else the page; none under the viewer, whose anchors are the
  // artifact's own selectors and are never looked up here
  const anchors = () => {
    const at = spot();
    return at.art ? null : at.peek ? document.getElementById('drawer-body') : pageRoot();
  };
  const good = (a) => a && typeof a === 'object' && typeof a.k === 'string' && a.k !== '' && bytes(a.k) <= 200
    && [a.x, a.y].every((n) => typeof n === 'number' && n >= 0 && n <= 1);
  // a point over el as { k, x, y }: the nearest marked element around it, and how far across that the point is
  function anchorAt(el, px, py) {
    const box = anchors(), on = el && el.closest ? el.closest('[data-presence]') : null;
    if (!box || !on || !box.contains(on)) return null;
    const r = on.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    const part = (n) => Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000;
    const a = { k: on.getAttribute('data-presence'), x: part((px - r.left) / r.width), y: part((py - r.top) / r.height) };
    return good(a) ? a : null;
  }
  // my pointer: null (it left), { el, clientX, clientY }, a ready { k, x, y }, or @6's { t: 'move', a }; art (a
  // '<slug>@<version>') says it is on that artifact: said in here first, kept until a move without it, the mouse read on
  // the page again, or a new head
  function sendMove(move, { art = null } = {}) {
    const was = C.art;
    C.art = part(art); // first: an element's anchor depends on the spot
    let a = move ?? null;
    if (a && a.t !== undefined) a = a.t === 'move' ? a.a ?? null : undefined;
    if (a && a.el) a = anchorAt(a.el, a.clientX, a.clientY) || undefined;
    if (!S.live || (a !== null && !good(a))) { C.art = was; return false; }
    // page code speaks now: a reading of the mouse still due would come after it and cancel it
    clearTimeout(C.timer);
    C.timer = null;
    C.pt = null;
    here();
    if (!tell(a)) return false;
    C.byPage = a !== null;
    return true;
  }
  function tell(a) {
    if (a) a = { k: a.k, x: a.x, y: a.y };
    if (!send({ t: 'move', a })) return false;
    C.sent = JSON.stringify(a);
    C.byPage = false;
    return true;
  }
  // my mouse read where it is now, at most once every 70 ms: what it did in between is dropped, and where it came to
  // rest is read at the window's end. The same place again is not sent, unless someone new is here to see it. With nobody
  // else here it isn't read at all, unless page code's art is still to be let go
  function sample() {
    if (C.timer !== null || (!C.on.size && C.art === null)) return;
    const wait = C.at + 70 - Date.now();
    C.timer = setTimeout(() => {
      C.timer = null;
      if (!S.live || C.pt === null) return;
      C.at = Date.now();
      const a = C.pt.gone || noCursors() ? null : anchorAt(document.elementFromPoint(C.pt.x, C.pt.y), C.pt.x, C.pt.y);
      // gone (out of the window, or into a frame): said once, then not read again. Into a frame page code already
      // speaks for (its move can come before this event), nothing is said
      const framed = C.pt.gone === 'frame' && C.byPage;
      if (C.pt.gone) C.pt = null;
      const again = C.again && a !== null;
      C.again = false;
      if (framed || (!again && JSON.stringify(a) === (C.sent ?? 'null'))) return;
      C.art = null;
      here();
      tell(a);
    }, Math.max(0, Math.min(70, wait)));
  }
  // a spot newly said, or shown or hidden (null: the socket closed): a hidden page hears no moves, so what was heard
  // before is over, and my pointer is said again
  function moved(at, visible) {
    const key = at && `${visible} ${spotKey(at)}`;
    if (key !== null && key === C.spot) return;
    C.spot = key;
    C.sent = null;
    C.on = new Set(at ? beside().map((x) => x.conn) : []);
    C.moves.clear();
    redraw();
    if (C.pt) sample();
  }
  // everyone but you with a shown connection on this spot, one entry per connection
  function beside() {
    const key = spotKey(spot()), out = [];
    for (const { person } of presenceFaces.list(S.people, { you: S.you })) {
      for (const c of person.conns) if (c && typeof c.conn === 'string' && c.visible === true && c.at && typeof c.at === 'object' && spotKey(c.at) === key) out.push({ person, conn: c.conn });
    }
    return out;
  }
  function keepMoves() {
    const on = new Set(beside().map((x) => x.conn));
    for (const conn of C.moves.keys()) if (!on.has(conn)) C.moves.delete(conn);
    // the relay keeps no moves: a still mouse is said again for someone new here
    const fresh = [...on].some((conn) => !C.on.has(conn));
    C.on = on;
    if (fresh && C.pt) { C.again = true; sample(); }
    redraw();
  }
  function heard(m) {
    if (typeof m.conn !== 'string') return;
    if (good(m.a)) C.moves.set(m.conn, { k: m.a.k, x: m.a.x, y: m.a.y });
    else C.moves.delete(m.conn);
    redraw();
  }
  // the block's own place: the first element marked k that shows at that point of it. One scrolled away, clipped or
  // covered has something else there, so its cursor hides
  function placeHere(k, x, y) {
    const box = anchors();
    if (!box) return null;
    for (const el of document.querySelectorAll(`[data-presence="${CSS.escape(k)}"]`)) {
      if (!box.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) continue;
      const px = Math.min(r.right - 1, r.left + x * r.width), py = Math.min(r.bottom - 1, r.top + y * r.height);
      const hit = document.elementFromPoint(px, py);
      if (hit && el.contains(hit)) return { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    return null;
  }
  function cursorEl({ person, conn }) {
    const el = document.createElement('div');
    el.setAttribute('data-cursor', conn);
    el.style.cssText = `position: absolute; left: 0; top: 0; pointer-events: none; --c: var(--${presenceFaces.tone(person.id)}, var(--fg-2))`;
    el.innerHTML = '<svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true" style="display: block"><path d="M1 1v13l3.6-3.2L7 16.5l2.4-1L7 10h5z" style="fill: var(--c); stroke: #fff; stroke-width: 1.2"/></svg>'
      + `<span style="position: absolute; left: 12px; top: 14px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 6px; border-radius: 6px; background: var(--c); color: #fff; font: 600 11px/16px var(--sans)">${escHtml(presenceFaces.nameOf(person).trim().split(/\s+/)[0])}</span>`;
    return el;
  }
  // one layer: each cursor moved by transform alone, eased to a new pointer and at once when only the page moved. One
  // whose place is the same is left alone: another person's move must not cut its easing short
  function drawLayer(layer, { place, drawn }) {
    const w = layer.clientWidth, h = layer.clientHeight, seen = new Set();
    for (const x of noCursors() ? [] : beside()) {
      const a = C.moves.get(x.conn);
      let r = null;
      try { r = a ? place(a.k, a.x, a.y) : null; } catch {}
      if (!r || ![r.x, r.y, r.w, r.h].every(Number.isFinite)) continue;
      const px = Math.round(r.x + a.x * r.w), py = Math.round(r.y + a.y * r.h);
      if (px < 0 || py < 0 || px > w || py > h) continue;
      seen.add(x.conn);
      let d = drawn.get(x.conn);
      if (!d) { d = { el: cursorEl(x), a }; drawn.set(x.conn, d); layer.appendChild(d.el); }
      if (d.px !== px || d.py !== py) {
        d.el.style.transition = d.a !== a && !(C.still && C.still.matches) ? 'transform 80ms linear' : 'none';
        d.el.style.transform = `translate(${px}px, ${py}px)`;
      }
      Object.assign(d, { a, px, py });
    }
    for (const [conn, d] of drawn) if (!seen.has(conn)) { d.el.remove(); drawn.delete(conn); }
  }
  function dropLayers() {
    for (const layer of C.layers.keys()) if (layer.isConnected === false) C.layers.delete(layer);
  }
  // the cursors of the people on your spot in layer, now and whenever one changes, until the layer leaves the
  // document; place(k, x, y) gives an anchor's { x, y, w, h } in the layer, or null. Called again, place is replaced
  function drawCursors(layer, place = placeHere) {
    dropLayers();
    const l = C.layers.get(layer) || { drawn: new Map() };
    l.place = place;
    C.layers.set(layer, l);
    drawLayer(layer, l);
  }
  // every layer again in the next frame, at most once a frame, and only while there is a cursor to draw or take out
  function redraw() {
    if (C.queued || ((noCursors() || !C.moves.size) && ![...C.layers.values()].some((l) => l.drawn.size))) return;
    C.queued = true;
    const run = () => {
      C.queued = false;
      if (!C.own && C.started && document.body) {
        C.own = document.createElement('div');
        C.own.className = 'pres-layer';
        C.own.setAttribute('aria-hidden', 'true');
        document.body.appendChild(C.own);
        C.layers.set(C.own, { place: placeHere, drawn: new Map() });
      }
      dropLayers();
      for (const [layer, l] of C.layers) drawLayer(layer, l);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  }
  // data-presence on every record drawn in box (a page's section, or the peek's body): <type>:<id>, from its
  // data-subject, data-open or data-lib-id, or a record link: in a peek every one, on a page one outside any record. A
  // link or a span marks the list item or table row it is in, or itself when another record has that row. The same
  // record again in box is <type>:<id>~2, ~3
  const RECORD = '[data-subject], [data-open], [data-lib-id]';
  function recordOf(el) {
    const s = el.getAttribute('data-subject');
    if (s) return s;
    const h = (el.getAttribute('data-open') || el.getAttribute('href') || '').replace(/^#/, '');
    const lib = el.getAttribute('data-lib-id');
    if (!h) return lib ? `lib:${lib}` : null;
    const m = /^([a-z-]+)(?:\/([^?]+)|\?(.*))/.exec(h), known = S.routes && S.routes.links;
    if (!m || !known || !Object.hasOwn(known, m[1])) return null;
    let id = m[2];
    if (id === undefined) id = new URLSearchParams(m[3]).get('path') || '';
    else try { id = decodeURIComponent(id); } catch {}
    return id ? `${m[1] === 'q' ? 'question' : m[1]}:${id}` : null;
  }
  function markRecords(box) {
    const count = new Map(), done = new Map();
    const mark = (el) => {
      let v = recordOf(el);
      if (!v) return;
      const up = el.parentElement.closest(RECORD);
      let on = el;
      if (el.localName === 'a' || el.localName === 'span') {
        const row = el.closest('li, tr');
        if (row && box.contains(row) && (!up || up.contains(row))) on = row;
      }
      if (done.has(on) && done.get(on) !== v) on = el;
      if (done.has(on)) return;
      // inside its own record's card: the card is the anchor
      for (let o = on.parentElement; o && o !== box; o = o.parentElement) if (done.get(o) === v) { if (on.hasAttribute('data-presence')) on.removeAttribute('data-presence'); return; }
      done.set(on, v);
      const n = (count.get(v) || 0) + 1;
      count.set(v, n);
      if (n > 1) v = `${v}~${n}`;
      if (bytes(v) > 200) v = presenceHash(v);
      if (on.getAttribute('data-presence') !== v) on.setAttribute('data-presence', v);
    };
    for (const el of box.querySelectorAll(RECORD)) mark(el);
    for (const a of box.querySelectorAll('a[href^="#"]')) if (!a.matches(RECORD) && (box.id === 'drawer-body' || !a.parentElement.closest(RECORD))) mark(a);
  }
  // my mouse, the marks kept as the page redraws, and what moves an anchor without a message
  function cursors() {
    C.started = true;
    if (typeof matchMedia === 'function') {
      C.off = matchMedia('(max-width: 700px), (pointer: coarse)');
      C.still = matchMedia('(prefers-reduced-motion: reduce)');
      if (C.off && C.off.addEventListener) C.off.addEventListener('change', () => { redraw(); sample(); });
    }
    const main = pageRoot(), peek = document.getElementById('drawer-body');
    if (!main || typeof MutationObserver !== 'function') return;
    const at = (e) => { C.pt = { x: e.clientX, y: e.clientY, gone: e.target && e.target.localName === 'iframe' ? 'frame' : null }; sample(); };
    document.addEventListener('mousemove', at, { capture: true, passive: true });
    document.addEventListener('mouseover', at, { capture: true, passive: true });
    document.documentElement.addEventListener('mouseleave', () => { C.pt = { x: 0, y: 0, gone: 'out' }; sample(); });
    const shifted = () => { redraw(); if (C.pt) sample(); };
    document.addEventListener('scroll', shifted, { capture: true, passive: true });
    document.addEventListener('transitionend', shifted, true);
    window.addEventListener('resize', shifted);
    // something opened over the page or closed: a child of body, a body class, or hidden or open anywhere
    if (document.body) {
      new MutationObserver(shifted).observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
      new MutationObserver(shifted).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['hidden', 'open'] });
    }
    const boxes = [...main.querySelectorAll('section[data-page]'), ...(peek ? [peek] : [])];
    for (const b of boxes) markRecords(b);
    const obs = new MutationObserver((list) => {
      const hit = new Set();
      for (const m of list) { const b = boxes.find((x) => x.contains(m.target)); if (b) hit.add(b); }
      for (const b of hit) markRecords(b);
      shifted();
    });
    for (const b of boxes) obs.observe(b, { childList: true, subtree: true });
    if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(shifted); for (const b of [main, ...boxes]) ro.observe(b); }
  }
  // the hub's word (dashboard-shell@3, presence@1 §9), every guard in @3's order; a hub-base's origin is kept
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('message', S.hubWord = (ev) => {
      if (ev.source !== window.parent || window.parent === window) return;
      const m = ev.data;
      if (!m || typeof m !== 'object') return;
      if (m.devteam === 'hub-base') {
        if (ev.origin === location.origin || ev.origin === 'null' || typeof m.base !== 'string' || m.base.length > 2048) return;
        let u = null;
        try { u = new URL(m.base); } catch {}
        // a base from another origin than the kept one: what the old origin said about visibility no longer counts
        if (u && /^https?:$/.test(u.protocol) && !u.username && !u.password && S.hubOrigin !== ev.origin) {
          const was = S.hubVisible;
          S.hubOrigin = ev.origin;
          S.hubVisible = null;
          if (was === true) recheck();
        }
        return;
      }
      if (m.devteam !== 'hub-visible' || S.hubOrigin === null || ev.origin !== S.hubOrigin || typeof m.visible !== 'boolean') return;
      S.hubVisible = m.visible;
      recheck();
    });
  }
  return {
    start({ routes = null, socket = typeof WebSocket === 'function' ? WebSocket : null, framed = 'hub' } = {}) {
      if (S.started) return;
      Object.assign(S, { started: true, routes, Socket: socket, framed: framed === 'shown' ? 'shown' : 'hub' });
      document.addEventListener('visibilitychange', recheck);
      // double quotes: the kit's chain finds the router's own hashchange listener by its single-quoted text
      window.addEventListener("hashchange", () => { C.art = null; });
      window.addEventListener("hashchange", recheck);
      window.addEventListener("hashchange", later);
      marks();
      faces();
      smallFaces();
      cursors();
      connect();
      recheck();
    },
    // page code's parts: a key present (null included) overrides the head's; thread only from here
    setAt(parts) {
      for (const k of KEYS) if (parts && Object.hasOwn(parts, k)) S.parts[k] = part(parts[k]);
      here();
      later();
    },
    // kit-1764: that listener, for the hub's messages kept from before it was in (views/terminal/early.ts)
    hubWord: (ev) => S.hubWord?.(ev),
    recheck,
    send: sendMove,
    drawCursors,
    onChanged(fn) { fns.changed.push(fn); },
    onLive(fn) { fns.live.push(fn); },
    onDrop(fn) { fns.drop.push(fn); },
    onPeople(fn) { fns.people.push(fn); },
    onMove(fn) { fns.move.push(fn); },
    // (@8) each drawing (where a page bar is), with { people, you, spot, live, ever }: the page draws its small stacks
    onDraw(fn) { fns.draw.push(fn); },
    live: () => S.live,
    you: () => S.you,
    people: () => S.people,
    spot,
  };
})();
/* presence-client end */
