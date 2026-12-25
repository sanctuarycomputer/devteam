// thread-parts@1 (kit-1758), filled by kit-1773: links to a question or a turn (index.html's thread-links lines, #990),
// the click on a permalink, and Copy link's press and bars (its permalinkHead and copyLink regions, #990 and #1149; the
// button itself is lib/copy-link.ts's).
//   headU()      the turn the address names, or null
//   uDrop()      that turn dropped from the address, in place, and the mark with it
//   tlMarkU()    the turn marked in the open card, and scrolled to once
//   inboxMark()  the Inbox card the address names, marked while it is open
//   MARK         the turn marked
//   bootLinks()  the regions' load statements, run once by thread's client
// Each line is the page's but for these: types; TH, TL, AV and HERE are their views' state's; VIEWER is viewer(); HUB_BASE
// is hubRoute's; history.replaceState is replaceEntry. A port reads its imports inside its functions, never at load: the
// seam tests load a part with its imports faked (test/lib/load-part.mjs). UNFILLED stays, empty: they read it.
// `Loose` is `any`: index.html's values have no declared types.
import { copyLinkButton, permalinkHead, permalinkPrefixes, wireCopyLink } from '../../lib/copy-link';
import { hubRoute } from '../../lib/hub-route';
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { REMEMBERED, peekHead } from '../../shared/shell/shell';
import { pageHeadNow } from '../board/filters';
import { redrawNow } from '../data';
import { dataState } from '../data/state';
import { refreshDrawer } from '../peeks';
import { esc, headFor, parseHead, withPage } from '../shell';
import { $ } from '../shell/page';
import { replaceEntry } from '../shell/pop';
import { viewer } from '../shell/state';
import { tlCard } from '../thread';
import { threadState } from '../thread/state';
import { FEED, inboxCardOf } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
// the view first, as data/router.ts does: entered by ./stage, the cycle runs viewer/client.tsx before stage's body
import '../viewer';
import { viewerHead } from '../viewer/stage';
import { viewerState } from '../viewer/state';

type Loose = any;

export const UNFILLED: readonly string[] = [];

/* thread-links start */
// A turn's address (kit-270, dashboard-shell@5 §6): u, read from the head in force each time, so a head rewritten
// without it (a drop, another t) marks nothing. A talk/<t>?u=<u> head's own; a page head's only beside its t.
export function headU(): Loose {
  const h = location.hash.slice(1);
  if (h.startsWith('talk/')) return h.includes('?') ? new URLSearchParams(h.slice(h.indexOf('?') + 1)).get('u') || null : null;
  const p: Loose = parseHead(location.hash, SHELL_ROUTES);
  if (p.link !== undefined || p.legacy) return null;
  return p.state.t && p.state.u ? p.state.u : null;
}
// The marked turn: its id, the element holding the mark now (the one the observer watches), whether it was seen in
// view, and the u it was last scrolled to (once per value: a redraw or a route to the same u scrolls nothing).
export const MARK: Loose = { id: null, el: null, seen: false, scrolled: null };
// Seen, then scrolled out of view: u is dropped. An entry from any element but the one marked now (one a redraw
// replaced, or removed) is ignored, so a redraw never drops u.
const MARK_IO: IntersectionObserver | null = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.target !== MARK.el || !e.target.isConnected) continue;
    if (e.isIntersecting) MARK.seen = true;
    else if (MARK.seen) uDrop();
  }
}, { threshold: 0 }) : null;
function markReset(): void {
  if (MARK.el) MARK_IO?.unobserve(MARK.el);
  for (const x of document.querySelectorAll('.tl-turn[data-marked]')) x.removeAttribute('data-marked');
  MARK.id = MARK.el = MARK.scrolled = null;
  MARK.seen = false;
}
// The turn the head's u names, in the open card's turns (the panel's, a floating card's, a question view's chat),
// marked, and the first time for this u, once it is drawn where it can show, scrolled into view. A u naming no
// drawn turn marks nothing. Run after each draw of the turns and at the end of each route.
export function tlMarkU(): void {
  const u = headU(), turns = document.getElementById('tl-c-turns');
  const el = u && turns ? turns.querySelector(`.tl-turn[data-u="${CSS.escape(u)}"]`) : null;
  if (!el || u !== MARK.id) {
    if (MARK.id !== null || document.querySelector('.tl-turn[data-marked]')) markReset();
    if (!el) return;
    MARK.id = u;
  }
  for (const x of document.querySelectorAll('.tl-turn[data-marked]')) if (x !== el) x.removeAttribute('data-marked');
  if (!el.hasAttribute('data-marked')) el.setAttribute('data-marked', '');
  if (MARK.el !== el) { if (MARK.el) MARK_IO?.unobserve(MARK.el); MARK.el = el; MARK_IO?.observe(el); }
  if (MARK.scrolled !== u && el.getClientRects().length) { el.scrollIntoView({ block: 'center' }); MARK.scrolled = u; }
}
// The Inbox card the head's i names, while it is the one open (kit-270, dashboard-shell@5 §6): marked; no other card
// is. Only #questions' own cards: a marked turn in a question view's chat is tlMarkU's.
export function inboxMark(): void {
  const box = $('questions');
  if (!box) return;
  const c: Loose = threadState.TH.i ? inboxCardOf(threadState.TH.i) : null, el = c && FEED.open === c.id ? c : null;
  for (const x of box.querySelectorAll(':scope > [data-marked]')) if (x !== el) x.removeAttribute('data-marked');
  if (el && !el.hasAttribute('data-marked')) el.setAttribute('data-marked', '');
}
// u dropped from the head in force, in place (replaceState: kit-268's wrapper posts the head), and the mark with it
export function uDrop(): void {
  const h = location.hash;
  markReset();
  if (h.startsWith('#talk/')) {
    if (!h.includes('?')) return;
    const q = h.indexOf('?'), qs = new URLSearchParams(h.slice(q + 1));
    if (!qs.has('u')) return;
    qs.delete('u');
    const rest = qs.toString();
    replaceEntry(history.state, '', `${h.slice(0, q)}${rest ? `?${rest}` : ''}`);
  } else {
    const p: Loose = parseHead(h, SHELL_ROUTES);
    if (p.link !== undefined || p.legacy || p.state.u === undefined) return;
    const state = { ...p.state, u: undefined };
    replaceEntry(withPage(history.state, headFor({ page: p.page, state: { ...state, p: undefined } })), '', headFor({ page: p.page, state }));
  }
  dataState.HERE = history.state;
}
/* thread-links end */
/* copyLink start */
// Copy link (kit-271, dashboard-shell@9 §8, §10): every view a button links is copied in the pinned form, the page in
// force with each of its remembered filters and th written, empty when unset, so the opening browser fills in nothing.
// The page head without p, pinned: { page, state }.
function copyLinkPinned(): Loose {
  const h: Loose = pageHeadNow();
  const state = { ...h.state };
  delete state.p;
  for (const k of REMEMBERED[h.page] || []) if (state[k] === undefined) state[k] = '';
  if (state.th === undefined) state.th = '';
  return { page: h.page, state };
}
// The viewer's view as p, or null: none in a viewer tab, none for an image (showUpload's AV = { upload }, which no p names),
// none when viewerHead() can't name it.
function copyLinkViewer(): Loose {
  if (viewer()) return null;
  try { return viewerState.AV?.upload ? null : viewerHead(); } catch { return null; }
}
// The head (with '#') a Copy link of this kind links, read at the press; null for a viewer showing nothing p can name,
// and for a thread card showing a draft or a pending send. arg: { open } a menu's peek, { id } a card's, { u } a turn's.
function copyLinkHead(kind: Loose, arg: Loose = {}): Loose {
  const pin = copyLinkPinned();
  const at = (extra: Loose) => headFor({ page: pin.page, state: { ...pin.state, ...extra } });
  if (kind === 'peek') return at({ p: (parseHead(location.hash, SHELL_ROUTES) as Loose).state?.p });
  if (kind === 'viewer') { const v = copyLinkViewer(); return v === null ? null : at({ p: v }); }
  // a card's own peek, never the open one's; an open peekHead rejects copies the page
  if (kind === 'card') return at({ p: peekHead(arg.open, SHELL_ROUTES) ?? undefined });
  if (kind === 'inbox') return at({ t: undefined, u: undefined, th: 'inbox', i: arg.id });
  if (kind === 'answered') return at({ p: `q/${arg.id}` });
  if (kind === 'thread' || kind === 'turn') {
    const card = $('tl-card');
    const key = card?.dataset.key || '';
    const t = key && !key.startsWith('new:') && !key.startsWith('pending-') ? key : null;
    if (t === null) return null;
    const u = kind === 'turn' && arg.u ? arg.u : undefined;
    // floating (not in the panel, not in a question's view), or in a viewer tab: the thread's link head
    if (viewer() || (!card!.closest('#th-card-slot') && !card!.closest('.qv-chat-slot'))) return `#talk/${encodeURIComponent(t)}${u ? `?${new URLSearchParams({ u })}` : ''}`;
    const th = ['open', 'resolved', 'inbox', 'questions'].includes(pin.state.th) ? pin.state.th : 'open';
    return at({ th, t, u, i: th === 'inbox' || th === 'questions' ? pin.state.i : undefined });
  }
  return headFor(pin);
}
// The URL copied: the hub's base when kit-268 accepted one (read at the press), else this page's own address, then
// the head without '#', whatever its length.
const copyLinkUrl = (head: Loose) => permalinkPrefixes()[0] + String(head).replace(/^#/, '');
// A menu's kind, decided at the press from where it sits: the first test that holds wins.
const copyLinkMenuKind = (b: Loose) => (b.closest('.tl-turn[data-u]') ? 'turn' : b.closest('#questions') ? 'inbox' : b.dataset.clOpen ? 'card' : b.closest('#drawer') ? 'peek' : 'page');
// The three static bars' buttons, placed once at load: the page bar's after the title, the peek header's before its ×
// (neither in a viewer tab), the viewer's after Open in new tab, shown only while it has a view to link (copyLinkViewer).
function copyLinkBars(): void {
  const el = (html: string): Loose => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };
  if (!viewer()) {
    $('page-title')?.after(el(copyLinkButton('page', { icon: true })));
    $('drawer-close')?.before(el(copyLinkButton('peek', { icon: true })));
  }
  const tab = $('av-tab');
  if (!tab) return;
  const link = el(copyLinkButton('viewer', { icon: true }));
  link.id = 'av-link';
  tab.after(link);
  const sync = () => { link.hidden = copyLinkViewer() === null; };
  sync();
  new MutationObserver(sync).observe(tab, { attributes: true, attributeFilter: ['href'] });
}
/* copyLink end */

export function bootLinks(): void {
  // first: a button drawn, or a link read, before this is nothing
  wireCopyLink({ esc, hubRoute, viewer });
  // One click on a link this page drew (kit-270): this instance's permalink pasted in a turn or a message
  // (data-permalink), or any link in rendered markdown (a goal's TL;DR, the file viewer). A permalink, or a markdown
  // link whose resolved href is one, routes in place (in /view/, a tab at its head); any other http(s) markdown link
  // opens a tab with no opener (a mailto: or tel: link is the browser's, task-5 F2). Left as they are: a click another
  // handler took, a modified or other-button click, kit-100's own Inbox links, and in /view/ a #head link (viewerTalk's).
  document.addEventListener('click', (e: Loose) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    if (!a || !(a.matches('[data-permalink]') || a.closest('.md.tldr, .md[data-md="rendered"]'))) return;
    if (a.matches('[href="#inbox"]') || a.closest('[data-answered-go], [data-q-inbox]')) return;
    if (viewer() && (a.getAttribute('href') || '').startsWith('#')) return;
    const head = permalinkHead(a.href);
    if (!head && !/^https?:$/.test(a.protocol)) return;
    e.preventDefault();
    if (head && !viewer()) location.hash = head;
    else window.open(head ? `/${head}` : a.href, '_blank', 'noopener,noreferrer');
  });
  // A hub base that arrives after the turns, a peek or the Inbox were drawn (it comes on the frame's load): what
  // linkify drew is drawn again, once per new base. kit-268's own listener, registered after this one, decides whether
  // the base is good, so the base is read a task later.
  if (!viewer() && window.parent === window.top && window.parent !== window) {
    let drawnFor: string | null = null;
    window.addEventListener('message', (ev) => {
      if (ev.source !== window.parent || !ev.data || typeof ev.data !== 'object' || ev.data.devteam !== 'hub-base') return;
      setTimeout(() => {
        const base = hubRoute.HUB_BASE;
        if (base === drawnFor) return;
        drawnFor = base;
        (threadsPanelState.TL as Loose).sig = null;
        tlCard();
        refreshDrawer();
        // the Inbox's cards: a forced draw of the server's data as held or read (never the overlaid DATA: task-5 F1)
        redrawNow();
      }, 0);
    });
  }
  // One listener for every Copy link (capture: a press never also opens the card or the link it sits in).
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('[data-copy-link]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    let kind = b.dataset.copyLink;
    if (kind === 'menu') kind = copyLinkMenuKind(b);
    const head = copyLinkHead(kind, { open: b.dataset.clOpen, id: b.dataset.clId, u: b.dataset.clU || b.closest('.tl-turn[data-u]')?.dataset.u });
    if (head === null) return;
    const icon = b.classList.contains('icon-btn');
    const say = (w: Loose) => {
      if (!icon) { b.textContent = w; return; }
      b.setAttribute('aria-label', w);
      b.title = w;
      clearTimeout(b.copyLinkReset);
      b.copyLinkReset = setTimeout(() => { b.setAttribute('aria-label', 'Copy link'); b.title = 'Copy link'; }, 2000);
    };
    const url = copyLinkUrl(head);
    Promise.resolve().then(() => navigator.clipboard.writeText(url)).then(() => say('Copied'), () => say('Select and copy'));
  }, true);
  copyLinkBars();
}
