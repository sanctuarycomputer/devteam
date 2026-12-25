// thread-parts@1 (kit-1758): the session behind a thread, and a reply as it is written, filled by kit-1769 from
// index.html's IT-2 lines (#1216: T_BADGE, tlSessionDraw, sjLine and their click listener) and qt-stream's tlDot
// (#1005).
//   tlSessions(map)    the read's sessions, as TL.sessions has them (tlRefresh passes an object or null)
//   tlSessionDraw(t)   the card's badge, its Terminal button and the spot chip
//   tlDot(t)           whether a session is replying now
//   bootSessionLine()  the click listener, run once by thread's client
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
import { tlEl } from '../../lib/threads-panel-rules';
import { esc } from '../shell';
import { viewer } from '../shell/state';
import { TERM, termSessionOf, termTabsOff } from '../terminal/term';
import { tlDraw } from '../thread';
import { tCardState } from '../threads-core';
import { thGo, tlOpen } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

// kit-1758's seam gave the unfilled dot tlTyping through here; filled, tlDot reads tCardState itself. Kept exported:
// views/thread/wire.ts still calls it
export function wireSessionLine(_o: { tlTyping: Loose }) {}

// IT-2: each open thread's own session's state (the badge), null with owner_sessions off
export function tlSessions(map?: Loose): Loose { return map; }

// Whether a session is replying now (the dot shows): the card's state line says it is responding. The one test, for the
// chat and the Inbox feed row (feedThread) alike; never read from tlTyping's html, which holds the replier's words.
export function tlDot(t?: Loose): boolean {
  if (!t || t.status === 'resolved') return false;
  return / is responding…$/.test(tCardState(t, Date.now(), threadsPanelState.TL.typed?.[t.id], threadsPanelState.TL.pane) ?? '');
}

// IT-2 (interactive threads, Pointing): the thread's own session. Its state badge, from /api/threads' sessions (the
// hello's look, every 10 s): not started; live as starting, working, waiting on you or plain; asleep; closed. Its
// Terminal button, while it is live (asleep it has no pane and takes no keys): the panel's Terminal tab on it. And
// the spot chip over the reply box: an element shift-clicked while the thread is open (tlStart) re-points it, sent
// with the next words as the turn's spot; × takes it off; one with its own open thread links to it.
export const T_BADGE: { [k: string]: string } = { none: 'not started', starting: 'live · starting', working: 'live · working', asking: 'live · waiting on you', live: 'live', asleep: 'asleep' };
export function tlSessionDraw(t?: Loose): void {
  const badge = tlEl('tl-c-badge') as Loose, term = tlEl('tl-card')?.querySelector('[data-tl-term]') as Loose, spot = tlEl('tl-c-spot') as Loose;
  if (!badge || !term || !spot) return;
  const named = t && !String(t.id).startsWith('pending-');
  // the panel's This thread tab, once opened, is the open thread's: another thread's card moves it there, so its
  // keys never go to a thread no longer open
  if (named && TERM.sessionT && TERM.sessionT !== t.id) termSessionOf(t.id);
  const st = !named || !threadsPanelState.TL.sessions ? null : t.status === 'resolved' ? 'closed' : threadsPanelState.TL.sessions[t.id] ?? null;
  const words = st === 'closed' ? 'closed' : T_BADGE[st] ?? '';
  if (badge.textContent !== words) badge.textContent = words;
  badge.hidden = !words;
  badge.dataset.state = st ?? '';
  term.hidden = !['starting', 'working', 'asking', 'live'].includes(st) || !!viewer() || termTabsOff();
  const sp = named && threadsPanelState.TL.spot?.thread === t.id ? threadsPanelState.TL.spot : null;
  const html = sp ? `<div class="tl-chip small" data-tl-spot><span class="muted">Pointing at</span> <b>${esc(sjLine(sp.subject))}</b>${sp.has ? ` <a href="#" class="linkish" data-tl-spot-thread="${esc(sp.has)}">its own thread</a>` : ''} <button type="button" class="ghost mini" data-tl-spot-off aria-label="Take the spot off: your words won't point at it" title="Take the spot off: your words won't point at it">×</button></div>` : '';
  if (spot.dataset.sig !== html) { spot.dataset.sig = html; spot.innerHTML = html; }
}
// a spot's one line: what it is, never the page's own words but its tag (the kind and the slug or name, and where)
export const sjLine = (s: Loose) => (s?.kind === 'artifact' ? `${s.slug}${s.path && s.path !== 'index.html' ? ` / ${s.path}` : ''}` : `${s?.name ?? ''}${s?.route ? ` ${s.route}` : ''}`) + (s?.anchor?.tag ? ` · ${s.anchor.tag}` : '');

// index.html's listener of these lines, added in its order
export function bootSessionLine(): void {
  document.addEventListener('click', (e: Loose) => {
    if (e.target.closest?.('[data-tl-spot-off]')) { threadsPanelState.TL.spot = null; return void tlDraw(); }
    const go = e.target.closest?.('[data-tl-spot-thread]');
    if (go) { e.preventDefault(); return void tlOpen(go.dataset.tlSpotThread); }
    if (e.target.closest?.('[data-tl-term]') && threadsPanelState.TL.open) { termSessionOf(threadsPanelState.TL.open); thGo({ th: 'session', focus: true }); }
  });
}
