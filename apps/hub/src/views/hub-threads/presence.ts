// kit-1011 (ruling m-20261129-230908207): hub-threads, presence. kit-1764: hub.html's "live: the hub's hooks on the
// shell's presence client" (#1071), on the shared client (@shared/presence), which owns the socket, here, the backoff
// and the hidden close; the hub's own socket that stood here is gone, as it went from hub.html. The client is
// wired here, at load, with the shell's four names its block reads, and `presence` put on the page as hub.html has it.
// kit-1765: hub.html's hubPresence (kit-639, kit-1405): the top bar's faces, the Overview repainted on each welcome,
// and the cursors' anchors on the hub's own pages. hub.html runs it as its script loads, before its boot's
// presConnect(); here presConnect() runs it once, first, when the hub's markup is there.
import { presence, presenceHash, wirePresence } from '@shared/presence';
import { escHtml, headFor, parseHead, shellPages } from '@shared/shell/shell';
import { paintOverview } from '../hub-overview';
import { $ } from '../hub-shell/panes';
import { tlActive } from './layer';
import { tlRefresh } from './send';
import { hubThreadsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;
// hub.html's TL: the view's state object (state.ts), which nothing reassigns
const TL = hubThreadsState.TL;

wirePresence({ escHtml, headFor, parseHead, shellPages });
if (typeof window !== 'undefined') Object.defineProperty(window, 'presence', { get: () => presence, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });

/* presence-hooks start */
// ---- live: the hub's hooks on the shell's presence client (dashboard-shell@6, presence@1 §8) ----
// The shell's presence object owns the socket, here, the backoff and the hidden close. On the hub's
// changed (its threads with the operator changed), and on a welcome after a drop, the hub reads its
// threads at once while the Overview shows, so the operator's reply appears when it is written. The polls
// stay as they are, the fallback while the socket is down or refused, and what brings the operator's state.
// here, when the thread open or the visibility changed; a thread id outside §5's set goes as h: and 16 hex
export function presHere() {
  presence.setAt({ page: 'hub', tab: null, peek: null, art: null, thread: TL.open ?? null });
}
export function presConnect() {
  startHubPresence();
  presence.onChanged(() => { if (tlActive()) tlRefresh(); });
  presence.onLive(({ again }: Loose) => { if (again && tlActive()) tlRefresh(); });
  presHere();
  presence.start({});
}
// hub.html's hubPresence, set once by startHubPresence()
export let hubPresence: Loose = null;
function startHubPresence() {
  if (hubPresence !== null) return;
  // hub.html's top-level ovBody (the Overview's body), read here once its markup is there
  const ovBody: Loose = $('ov-body');
  hubPresence =
// ---- who else is here, on the hub (presence@1 §9 and §11; kit-639) ----
// The top bar: the shell's own page-bar faces (dashboard-shell@6 §11), in a page bar of their own inside the
// hub's header, so the header keeps its class, its look and its children's places: the View only badge its last
// child, right after the tabs (kit-250), and Try the alpha drawn last (kit-964). The bar is drawn with flex
// order 1, after the tabs, and kept first in the header's DOM, before the alpha link (also order 1, prepended
// on the first draw), so the link is still drawn after it. Inline styles put back what the shell's .pagebar
// rule and the hub's header rule would set on it. Made here, before presConnect() starts the client, whose
// faces() finds header.pagebar and draws the faces, their label and their popover there.
// Each welcome also repaints the Overview, so its cards' faces appear once the hub knows which face is its own.
(() => {
  const head = document.querySelector('body > header');
  if (!head) return null;
  const bar = document.createElement('header');
  bar.className = 'pagebar hub-here';
  bar.style.cssText = 'order: 1; position: static; height: auto; align-self: stretch; display: flex; align-items: center; gap: 0; padding: 0; margin: 0 0 0 auto; border: 0; background: none; backdrop-filter: none; flex: none';
  head.prepend(bar);
  // first again whenever something is prepended before it (the alpha link, once)
  new MutationObserver(() => { if (head.firstElementChild !== bar) head.prepend(bar); }).observe(head, { childList: true });
  // each welcome repaints the Overview, whose cards draw faces only once the hub knows which face is its own (paintOverview returns unless the Overview shows)
  presence.onLive(() => paintOverview());
  // (kit-1405) the cursors' anchors on the hub's own pages, set here before presConnect() starts the client: each view a
  // section[data-page] the block marks and watches (overview, settings); each project's Overview card
  // project:<root> and each Settings row with a key setting:<its key> (~2, ~3 for a repeat), a value over 200 bytes its
  // presenceHash, marked again on every repaint, before the block's own observer redraws. A row with no key (a sign-in
  // method: each person's own) is never named, so a mouse there is on the Settings view, never on another's method
  for (const [id, name] of [['overview', 'overview'], ['settings-view', 'settings']]) $(id)?.setAttribute('data-page', name);
  const key = (v: Loose) => (new TextEncoder().encode(v).length > 200 ? presenceHash(v) : v);
  const set = (e: Loose, v: Loose) => { if (e.getAttribute('data-presence') !== v) e.setAttribute('data-presence', v); };
  const marks = () => {
    for (const c of ovBody.querySelectorAll('.ov-card[data-root]')) set(c, key(`project:${c.dataset.root}`));
    const count = new Map();
    for (const r of $('hub-settings').querySelectorAll('.set-row')) {
      const k = r.querySelector('.set-key')?.textContent.trim();
      if (!k) continue;
      const v = `setting:${k}`, n = (count.get(v) || 0) + 1;
      count.set(v, n);
      set(r, key(n > 1 ? `${v}~${n}` : v));
    }
  };
  const seen = new MutationObserver(marks);
  for (const box of [ovBody, $('hub-settings')]) seen.observe(box, { childList: true, subtree: true });
  return { bar };
})();
}
export function presVisibility() {
  presence.recheck();
}
/* presence-hooks end */
