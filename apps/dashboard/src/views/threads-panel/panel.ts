// kit-1004: the threads panel (index.html's threads-panel lines): the layer's pointing and pin mode, a thread
// started, the Inbox tab's routing, where a subject is and how it is reached, the threads read and relayed, a card
// opened and closed, the list, its rows and tabs, the panel's place in the URL, the in-panel thread and Back.
// kit-1128: kit-715's lines (36c3fc12, index.html:10872-12298): the route's i (a question's view) in subjectHead, tlRoute,
// thDraw, thGo, thRoute, thDecide, tlInPanel, thCurrent and thBack; feed.ts and question.ts are read only inside
// functions.
// kit-1469: kit-939's note rounds (5c67dd9b, index.html:13873-13908, 14980-15041, 15513): tsPins' round pins, the card
// head's #tl-c-nr, tCounts counting a round once, thRow's one row per round, thListHtml's drawn rows, thOpenRow's
// round card; thButton is a global, as the page's.
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { expose } from '../../shared/compat';
import { THREADS_KEY, TH_ID, TH_MARK, inInbox, settingRow, tButton, thAgo, thSeen, tlCursor, tlEl, tlHome, tlMark, tlOwn, tlVisible } from '../../lib/threads-panel-rules';
import { escHtml, tabPanel, tabSelected, threadsTabs } from '../../shared/shell/shell';
import { compoundBox } from '../attachments';
import { ANSWERED_HERE } from '../attachments/answers';
import { attachmentsState } from '../attachments/state';
import { govBlockAt, suggPageOf } from '../autonomy';
import { goHead, inboxCount, inboxTitle, route, showHead, typingIn } from '../data';
import { promptCount } from '../data/boot';
import { dataState } from '../data/state';
import { closeTarget, empty, esc, headFor, parseHead, sectionPage, stampFor, tabBar, withPage } from '../shell';
import { $ } from '../shell/page';
import { shell, viewer } from '../shell/state';
import { isTermTab, termSync, termTabsOff } from '../terminal';
import { askDraw, tState, thAdopt, tlCard, tlDraftPrune, tlDraw, tlHeld, tlMarkRow, tlPins, tlPinsInto, tlReplace, tsFrame, tsOn, tsPost, tsRaise } from '../thread';
import { threadState } from '../thread/state';
import { parseSettingView, parseSuggView, tFit, tFrameOn, tGoRoute, tKey, tLanded, tOverlay, tPendId, tPins, tSubjectAt, tWhere } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { NR_NONE, NR_ORDER, avShowMe, nrFocus, nrKey, nrLead, nrOf, nrOpen, nrPin, nrRow, tNoteState, tShot } from '../viewer';
import { viewerState } from '../viewer/state';
import { artHref, dlink, glink, qlink, tlink, words } from '../words';
import { threadsPanelState } from './state';
import { FEED, feedBack, feedBackHtml, feedDraw, feedOpen, feedRows, feedSync, inboxCardOf } from './feed';
import { qvBack, qvChatting, qvOf, qvRef } from './question';
import { replaceEntry } from '../shell/pop';
import { copyLinkButton } from '../../lib/copy-link';
import { hubCountsPost } from '../data/hub-counts';
import { TERM } from '../terminal/term';
import { headU, inboxMark, tlMarkU } from '../thread-parts/links';
import { liveFlashSoon, liveIs } from '../thread-parts/live';
import { tlSessions } from '../thread-parts/session-line';
import { sjCard, sjPeek } from '../thread-parts/subject-card';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// The section a point is in: its hash route (the Loop's with its tab), its box and its heading.
export function tlSection(el: Loose) {
  const sec = el?.closest?.('main > section[id]');
  if (!sec) return null;
  const h = sec.querySelector('h2');
  return { el: sec, view: `#${sec.id}${sec.id === 'loop' ? `/${dataState.TAB}` : ''}`, box: sec.getBoundingClientRect(), heading: (h?.firstChild?.textContent || h?.textContent || (threadsCoreState.T_SECTIONS as Loose)[sec.id] || '').trim() };
}
// What is under a point, past the layer's own; over the Threads panel nothing (it overlays the page below
// 900px, and the page behind it is not what the owner points at), except in its Inbox tab, where what is
// under the point is found as on a page (kit-100 spec §2.6).
export function tlHitAt(x: Loose, y: Loose) {
  const top = document.elementFromPoint(x, y);
  if (top?.closest?.('#threads') && !inInbox(top)) return null;
  const el = document.elementsFromPoint(x, y).find((e: Loose) => !tlOwn(e));
  return el ? tSubjectAt(el, x, y, tlSection) : null;
}
// The pin cursor at the point, what is under it outlined, and a chip with its name.
export function tlShow(x: Loose, y: Loose) {
  const hit = tlHitAt(x, y);
  threadsPanelState.TL.hit = hit ? { ...hit, x, y } : null;
  // nothing the layer can name here (the drawer, the sidebar, a bar): no pin, and the click is the page's
  if (!hit) { tlHide(); return; }
  tlCursor(x, y);
  const whole = hit.subject.kind === 'item' || !!parseSettingView(hit.subject.view) || parseSuggView(hit.subject.view) !== null || (!!hit.el && govBlockAt(hit.el) === hit.el);
  const r = whole ? hit.el.getBoundingClientRect() : { left: x - 12, top: y - 12, width: 24, height: 24 };
  tlMark(r, !whole, hit.title, x, y);
}
export function tlHide() {
  threadsPanelState.TL.hit = null;
  document.documentElement.classList.remove('tl-aiming');
  for (const id of ['tl-cursor', 'tl-hl', 'tl-chip']) tlEl(id)!.hidden = true;
}
// Pin mode: pointing without Shift, for a finger or a long look around, until Esc or the panel's Pin
// button again.
export function tlPinMode(on: Loose) {
  threadsPanelState.TL.pin = on;
  tlEl('tl-pinbtn')?.setAttribute('aria-pressed', String(on));
  document.documentElement.classList.toggle('tl-pinning', on);
  if (!on) tlHide();
  // over a frame, pin mode keeps the overlay up (and a wheel there scrolls the page in the frame)
  tsRaise(on);
}
// A card for a thread about to start: its subject fitted to the log's cap; nothing is written until
// the owner sends the first words.
// A subject with an open thread opens that thread instead (kit-97): one per subject, by tKey, as the kit
// refuses a second (subjectKey); a Settings or suggestion row by its view alone, wherever on it (spec §8).
export function tlStart(hit: Loose) {
  // IT-2: an artifact's or a preview's element shift-clicked while a thread with a session of its own is open re-points
  // that thread (the composer's spot chip), wherever the element is; one that has its own open thread is linked from
  // the chip. With no session (owner_sessions off), a new thread as before.
  const cur = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((t: Loose) => t.id === threadsPanelState.TL.open && t.status === 'open' && !String(t.id).startsWith('pending-')) : null;
  if (cur && threadsPanelState.TL.sessions && cur.id in threadsPanelState.TL.sessions && ['artifact', 'preview'].includes(hit.subject.kind)) {
    const sk = tKey(tFit(hit.subject));
    const has = threadsPanelState.TL.threads.find((t: Loose) => t.id !== cur.id && t.status === 'open' && t.subject && sk !== null && tKey(t.subject) === sk)?.id ?? null;
    threadsPanelState.TL.spot = { thread: cur.id, subject: tFit(hit.subject), has };
    tlDraw();
    return void tlEl('tl-c-text')?.focus();
  }
  const key = hit.subject.kind === 'page' ? parseSettingView(hit.subject.view) ?? parseSuggView(hit.subject.view) : null;
  const k = tKey(tFit(hit.subject));
  const had = threadsPanelState.TL.threads.find((t: Loose) => t.status === 'open' && t.subject && ((k !== null && tKey(t.subject) === k) || (key !== null && t.subject.kind === 'page' && t.subject.view === hit.subject.view)));
  if (had) return void tlOpen(had.id);
  threadsPanelState.TL.open = null;
  threadsPanelState.TL.resolving = false;
  threadsPanelState.TL.draft = { subject: tFit(hit.subject), title: hit.title, el: hit.subject.kind === 'item' || key !== null ? hit.el : null, px: hit.x + scrollX, py: hit.y + scrollY };
  tlDraftPrune();
  tlDraw();
  tlEl('tl-c-text')?.focus();
}
// The panel's Inbox tab over the page in force (kit-100 spec §2.4): thGo({ th: 'inbox' }), then scrollTo, an element
// in #th-inbox, brought into view inside #th-body once the tab shows and the element is drawn (thRouted and the
// render after: the next render() at most), and then(el) run on it. Any other Threads change (thGo) drops it, so a
// target never found can't scroll a later visit to the Inbox.
export let INBOX_AT: Loose = null;
export function inboxGo({ scrollTo = null, then = null }: Loose = {}) {
  // taken from a peek or the viewer over the open panel (900px and below), the panel comes on top: thShow (final-2 F2-1)
  threadState.TH.front = true;
  thGo({ th: 'inbox' });
  // set after thGo, which drops any target; its route, if a hashchange, comes later and finds this one
  INBOX_AT = scrollTo ? { sel: scrollTo, then } : null;
  inboxAt();
}
export function inboxAt({ rendered = false }: Loose = {}) {
  const at = INBOX_AT, box = $('th-inbox');
  if (!at) return;
  const el = box?.querySelector(at.sel);
  if (box && !box.hidden && threadState.TH.th === 'inbox' && el) {
    INBOX_AT = null;
    // a question's or an answered card: opened first, as its feed row would (kit-713)
    const card = el.closest('#questions > [id], #answered > [id]');
    // a question asked in an open thread shows there (D6): the road opens that thread
    const q = card ? (FEED.d?.questions || []).find((x: Loose) => `q-${x.id}` === card.id) : null;
    if (q?.thread && threadsPanelState.TL.threads.some((x: Loose) => x.id === q.thread && x.status === 'open')) return void thOpenRow(q.thread);
    if (card && FEED.open !== card.id) feedOpen(card.id);
    el.scrollIntoView({ block: 'center' });
    at.then?.(el);
  } else if (rendered) INBOX_AT = null;
}
// A thread whose home is the panel's Inbox tab (kit-100 spec §2.6): its subject an item drawn in #th-inbox (a
// question's open card), or a page subject whose view the router sends to th=inbox (an old Inbox page spot).
// Never in a /view/ tab, which has no Inbox.
export function tlInboxHome(t: Loose) {
  const s = t?.subject;
  if (viewer() || !s) return false;
  if (s.kind === 'item') return inInbox(tlHome(s));
  if (s.kind === 'page') { const p = parseHead(String(s.view ?? ''), SHELL_ROUTES); return p.link === undefined && !p.legacy && p.state?.th === 'inbox'; }
  return false;
}
// The row a page subject is about, when it is a Settings row's: its key, and the row if drawn.
export const tlSettingOf = (s: Loose) => { const key = s?.kind === 'page' ? parseSettingView(s.view) : null; return key ? { key, el: settingRow(key) } : null; };
// A suggestion's item on its page (Efficiency, Awareness), for its page subject: its id, and the item if drawn
export const tlSuggOf = (s: Loose) => { const id = s?.kind === 'page' ? parseSuggView(s.view) : null; return id === null ? null : { key: id, el: document.querySelector(`#${suggPageOf(s.view)} [data-sugg="${CSS.escape(id)}"]`) }; };
// The row a page subject is about: a Settings row's, or a suggestion's
export const tlRowOf = (s: Loose) => tlSettingOf(s) ?? tlSuggOf(s);
export function tlTargetRect(s: Loose) {
  if (s?.kind === 'artifact' || s?.kind === 'preview') return tsRect(s);
  if (s?.kind === 'item') { const el = tlHome(s); return tlVisible(el) ? el!.getBoundingClientRect() : null; }
  // a Settings row: its box, as an item's; none when it isn't shown
  const set = tlRowOf(s);
  if (set) return tlVisible(set.el) ? set.el!.getBoundingClientRect() : null;
  if (s?.kind === 'page') {
    // a spot on the old Inbox page: that page is gone, so no pin, and its card in the corner (kit-100 spec §2.6)
    if (tlInboxHome({ subject: s })) return null;
    const sec = document.getElementById(String(s.view).slice(1).split('/')[0]);
    if (!tlVisible(sec)) return null;
    // a spot on a Loop tab is on that tab: none while another is shown
    const tab = String(s.view).slice(1).split('/')[1];
    if (sec?.id === 'loop' && tab && tab !== dataState.TAB) return null;
    const b = sec!.getBoundingClientRect();
    const x = b.left + (s.at?.x ?? 0) * b.width, y = b.top + (s.at?.y ?? 0) * b.height;
    return { left: x - 12, right: x + 12, top: y - 12, bottom: y + 12, width: 24, height: 24 };
  }
  return null;
}
// Bring a subject into view: the Loop's tab it is on, the <details> it is in, then scroll to it.
export function tlGoTo(s: Loose) {
  // a spot on a preview: the stage on it, then its route, by go: a route from the log, so only a path
  // of the app's own (tGoRoute) is sent, and its lens checks again. A viewer shows only its own.
  if (s?.kind === 'preview') {
    if (viewerState.TS.kind === 'preview' && viewerState.TS.name === s.name) {
      const r = tGoRoute(s.route ?? '/', viewerState.TS.origin);
      if (r && r !== (viewerState.TS.route ?? '/')) tsPost({ type: 'go', route: r });
      return;
    }
    if (!viewer() && typeof s.name === 'string') location.hash = `#preview/${encodeURIComponent(s.name)}`;
    return;
  }
  // a spot on an artifact: the stage on it, at the version the thread is on (a published tree's too, kit-273), in the
  // dashboard; on it already, nothing (its old head, which the router writes as p over the page under it)
  if (s?.kind === 'artifact') {
    if (viewer() || (viewerState.AV && !viewerState.AV.preview && viewerState.AV.slug === s.slug && viewerState.AV.at === s.at && !$('artifact-view')!.hidden)) return;
    location.hash = artHref(s.slug, s.at);
    return;
  }
  // an item or a spot on a page: its page head, a new entry when that page (or Loop tab) isn't shown,
  // then the item scrolled into view once the page shows (the router's hashchange runs first)
  if (viewer() || (s?.kind !== 'item' && s?.kind !== 'page')) return;
  const head = subjectHead(s);
  const p = parseHead(head, SHELL_ROUTES);
  // (only when the hash changes: an assignment of the same hash fires no hashchange, and a listener
  // left behind would scroll to this subject on some later route)
  if (location.hash !== head && ((p as Loose).page !== shell.PAGE_NOW || ((p as Loose).page === 'loop' && ((p as Loose).state.lt || 'observe') !== dataState.TAB))) {
    addEventListener('hashchange', () => tlReveal(s), { once: true });
    location.hash = head;
    return;
  }
  tlReveal(s);
}
// A subject's page head (test/contracts/shell.md §6): an item's, the page its home element is on (with its Loop tab),
// else its kind's home page, else Overview; a page subject's view through the router's redirects
// (#loop/orient is orient's tab, #monitoring is #sensors), so views already in the log keep working.
export function subjectHead(s: Loose) {
  // a subject whose home is the Inbox tab: the page head in force (cold: talk's home, Overview) with th=inbox
  if (tlInboxHome({ subject: s })) {
    const p = parseHead(thHead(), SHELL_ROUTES);
    const state = { ...(p as Loose).state, th: 'inbox' };
    delete state.t;
    // an open question's: its view, i=<q-id> (kit-715)
    const qid = qvRef(s);
    if (qid) state.i = qid;
    return headFor({ page: (p as Loose).page, state });
  }
  if (s?.kind === 'item') {
    const el = tlHome(s);
    if (el) {
      const page = sectionPage(el);
      const tab = page === 'loop' ? (el.closest('.loop-panel') as Loose)?.dataset.panel : null;
      return headFor({ page, state: tab && tab !== 'observe' && dataState.LOOP_TABS.includes(tab) ? { lt: tab } : {} });
    }
    const k = String(s.ref).split(':')[0];
    return headFor(parseHead(Object.hasOwn(threadsCoreState.T_HOME, k) ? (threadsCoreState.T_HOME as Loose)[k] : 'overview', SHELL_ROUTES));
  }
  if (s?.kind === 'page') {
    const p = parseHead(String(s.view ?? ''), SHELL_ROUTES);
    if (p.link === undefined && !p.legacy) return headFor(p);
    // a view with a path the table doesn't redirect (#loop/<other>): its page, if it is one
    return headFor(parseHead((p as Loose).legacy ? (p as Loose).page : SHELL_ROUTES.pages.includes((p as Loose).kind) ? (p as Loose).kind : (p as Loose).home, SHELL_ROUTES));
  }
  return '#overview';
}
// On its page: an item's <details> opened and the item scrolled into view; the card placed again.
export function tlReveal(s: Loose) {
  const el = s?.kind === 'item' ? tlHome(s) : tlRowOf(s)?.el ?? null;
  if (el) {
    const det = el.closest('details');
    if (det && !det.open) det.open = true;
    el.scrollIntoView({ block: 'center' });
  }
  tlDraw();
}
// A #talk/<id> head (spec §4, §5): the card over its subject's page, the entry's stamp changed to that
// page in place (no entry added). Cold, the stamp's page (talk's home) shows while the threads are read;
// a read that lands after the hash moved on is dropped.
export async function tlRoute(id: Loose) {
  const at = location.hash;
  if (!threadsPanelState.TL.threads.some((x: Loose) => x.id === id)) {
    await tlRefresh();
    if (location.hash !== at) return;
  }
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id);
  if (!t) return;
  // a spot in a framed page (an artifact, a preview): today's, the stage opened on it by its own head
  if (t.subject?.kind === 'artifact' || t.subject?.kind === 'preview') return void tlOpen(id);
  // an open question's own thread (kit-715, dashboard-shell@5 (c)): that question's view on its chat side, the talk/
  // entry replaced by the page head its subject gives (th=inbox and i) with t, as thGo replaces it for a change of t
  if (qvOf(t)) { const sp: Loose = parseHead(subjectHead(t.subject), SHELL_ROUTES), u = headU(); return void goHead(headFor({ page: sp.page, state: { ...sp.state, t: id, ...(u ? { u } : {}) } }), { replace: true }); }
  // a thread with no subject drawn (kit-89 spec §2.5): the panel open on it, over the page the link was
  // clicked on (cold: talk's home), the recorded page head given th and t; the router's part draws it
  if (tlInPanel(t)) {
    const p = parseHead(thHead(), SHELL_ROUTES);
    replaceEntry(withPage(history.state, headFor({ page: (p as Loose).page, state: { ...(p as Loose).state, th: threadState.TH_LISTS.includes((p as Loose).state.th) && !isTermTab((p as Loose).state.th) ? (p as Loose).state.th : 'open', t: id } })), '');
    dataState.HERE = history.state;
    threadsPanelState.TL.route = id;
    return void thRoute();
  }
  // its subject's page head, the panel's th kept and t added (kit-89 spec §2.5)
  const cur = parseHead(thHead(), SHELL_ROUTES), sp = parseHead(subjectHead(t.subject), SHELL_ROUTES);
  // (a thread whose home is the Inbox keeps the th=inbox its subject's head has, kit-100 spec §2.6)
  const head = headFor({ page: (sp as Loose).page, state: { ...(sp as Loose).state, ...(threadState.TH_LISTS.includes((cur as Loose).state?.th) && !tlInboxHome(t) ? { th: isTermTab((cur as Loose).state.th) ? 'open' : (cur as Loose).state.th } : {}), t: id } });
  replaceEntry(withPage(history.state, head), '');
  dataState.HERE = history.state;
  // the page head changed after the router's part drew the panel from the old one
  thRoute();
  showHead(parseHead(head, SHELL_ROUTES), { keepScroll: t.subject?.kind === 'item' || !!tlRowOf(t.subject) });
  await tlOpen(id, false);
  threadsPanelState.TL.route = id;
  tlReveal(t.subject);
}
// The route left the talk/ entry whose card it opened: that card closes (the history is the route's).
export function tlLeave() {
  const id = threadsPanelState.TL.route;
  threadsPanelState.TL.route = null;
  if (threadsPanelState.TL.open !== id) return;
  threadsPanelState.TL.open = null;
  threadsPanelState.TL.resolving = false;
  tlDraw();
}
// Where a frame subject's pin is now, on the screen and in the frame (fx, fy): at its anchor's
// point inside the rect the lens last gave (clamped to it), or at its point alone; null when the
// stage doesn't show its page, the lens hasn't found it, or it is scrolled out of the frame.
export function tsRect(s: Loose) {
  if (!tsOn() || !tFrameOn(s, viewerState.TS)) return null;
  let x: Loose, y: Loose;
  if (s.anchor) {
    const id = viewerState.TS.keyOf.get(tKey(s));
    if (id) {
      // the lens watches it: its rect, or none while it hasn't found it (or says it can't)
      const r = viewerState.TS.rects.get(id)?.rect;
      if (!r) return null;
      x = r.x + Math.min(Math.max(0, s.anchor.point?.x ?? r.w), r.w);
      y = r.y + Math.min(Math.max(0, s.anchor.point?.y ?? 0), r.h);
    } else if (s.point) ({ x, y } = s.point); // an anchor with no selector to find it by: where it was clicked
    else return null;
  } else if (s.point) ({ x, y } = s.point);
  else return null;
  const fr = (tsFrame() as Loose).getBoundingClientRect();
  if (x < 0 || y < 0 || x > fr.width || y > fr.height) return null;
  const cx = fr.left + x, cy = fr.top + y;
  return { left: cx - 12, right: cx + 12, top: cy - 12, bottom: cy + 12, width: 24, height: 24, fx: x, fy: y };
}
// Ask the lens to watch every open thread's anchor on the page the stage shows, named by the thread's
// id (decision 7), whenever that set changes; it answers with rects, and sends them again as they
// move. Only ids and what the lens finds an anchor by (its own words for it) go: never a title, a
// turn or an outcome.
export function tsWatch() {
  if (!tsOn() || !viewerState.TS.ready) return;
  const groups = tPins(threadsPanelState.TL.threads).filter((g: Loose) => tFrameOn(g.subject, viewerState.TS) && typeof g.subject.anchor?.selector === 'string');
  viewerState.TS.keyOf = new Map(groups.map((g: Loose) => [tKey(g.subject), g.ids[0]]));
  const anchors = groups.map((g: Loose) => { const { selector, tag, text, rect } = g.subject.anchor; return { key: g.ids[0], anchor: { selector, tag, text, rect } }; });
  const sig = anchors.map((a: Loose) => a.key).join(' ');
  if (sig === viewerState.TS.watch) return;
  viewerState.TS.watch = sig;
  viewerState.TS.watching = new Set(anchors.map((a: Loose) => a.key));
  for (const k of viewerState.TS.rects.keys()) if (!viewerState.TS.watching.has(k)) viewerState.TS.rects.delete(k); // a rect of a thread no longer watched
  tsPost({ type: 'resolve', id: `r${++viewerState.TS.seq}`, anchors });
}
// The stage's pins, in the frame's coordinates over it: one per subject on the page it shows.
export function tsPins() {
  // none until this page's lens is ready: a point is only where the last page's pin was
  let arrived = false;
  const groups = !tsOn() || !viewerState.TS.ready ? [] : tPins(threadsPanelState.TL.threads).filter((g: Loose) => tFrameOn(g.subject, viewerState.TS));
  // an artifact note's pin (kit-939): its number in its round, the round in focus drawn as before and another muted
  const last = (g: Loose) => threadsPanelState.TL.threads.find((t: Loose) => t.id === g.ids[g.ids.length - 1]);
  const keys = new Set(groups.map((g: Loose) => nrKey(last(g))).filter(Boolean)), focus = keys.size ? nrFocus() : null;
  const pins = groups.map((g: Loose) => {
    const r = tsRect(g.subject);
    const nr = g.subject.kind === 'artifact' ? nrPin(last(g), keys, focus) : null;
    // a note with a session has a ring, one to check a check; a pin of several says the one that waits on the owner
    const states = threadsPanelState.TL.threads.filter((t: Loose) => g.ids.includes(t.id)).map(tNoteState);
    const note = g.subject.kind !== 'artifact' ? '' : (states as Loose).includes('check') ? ' check' : (states as Loose).includes('with') ? ' handed' : '';
    // a note someone else left that came on presence's changed (presenceLive)
    const arr = !!r && g.ids.some((id: Loose) => liveIs(`t:${id}`));
    arrived ||= arr;
    return r && { id: g.ids[g.ids.length - 1], cls: `tl-pin${g.ids.includes(threadsPanelState.TL.open) ? ' on' : ''}${note}${nr?.muted ? ' nr-muted' : ''}${arr ? ' tl-arrived' : ''}`, left: `${Math.round(r.fx - 11)}px`, top: `${Math.round(r.fy - 11)}px`, label: `${nr ? nr.label : `Thread ${g.n}`}${g.ids.length > 1 ? `, and ${g.ids.length - 1} more on this` : ''}${arr ? ', just now' : ''}`, html: `${nr ? nr.html : g.n}${g.ids.length > 1 ? `<sup>${g.ids.length}</sup>` : ''}` };
  }).filter(Boolean);
  // a stage pin pressed or focused is kept through a redraw as a page pin is (tlHeld): the press is
  // recorded for it too (the layer's pointerdown), though it sits on the stage, outside #tl
  tlPinsInto($('av-pins'), pins, tlHeld);
  if (arrived) liveFlashSoon();
}
// An artifact subject's fingerprint now, for "changed since": the stage's when it shows that version,
// else the dashboard's Library; for a published tree, main's (a tree never changes, so "changed
// since" means main has moved on from it, spec §5).
export function tArtFpNow(s: Loose) {
  // a canvas (kit-665): none, so no "changed since" (its page is where its threads are)
  if (((shell.DATA as Loose)?.library?.artifacts ?? []).some((a: Loose) => a.slug === s.slug && a.canvas === true)) return null;
  const tree = String(s.at).startsWith('tree:');
  if (viewerState.TS.kind === 'artifact' && viewerState.TS.slug === s.slug && (viewerState.TS.at === s.at || (tree && viewerState.TS.mainFp))) return tree ? viewerState.TS.mainFp : viewerState.TS.fp;
  return ((shell.DATA as Loose)?.library?.artifacts ?? []).find((a: Loose) => a.slug === s.slug && a.at === (tree ? 'main' : s.at))?.fp ?? null;
}
// The card: its head, then the chat, then the bar at its foot (kit-714): the bar's head (the state line, Resolve or
// Reopen at its top right), the resolve side (#tl-c-ready) or the reply box, and the error line both sides share.
export const tlCardFrame = () => `<div class="tl-head"><button type="button" class="linkish" id="tl-c-nr" hidden></button><span class="tl-title" id="tl-c-title"></span><span class="tl-badge small" id="tl-c-badge" hidden></span><span class="grow"></span><button type="button" class="ghost mini" data-tl-term hidden title="This thread's agent, in its own terminal">Terminal</button><button type="button" class="ghost" data-tl-close aria-label="Close">×</button></div>
  <div id="tl-c-ask"></div><div id="tl-c-ctx"></div><div class="tl-turns" id="tl-c-turns"></div>
  <div class="tl-compose tl-bar" id="tl-c-bar"><div class="tl-bar-h"><div class="tl-st small muted"><span id="tl-c-state" role="status" aria-live="polite"></span></div><span id="tl-c-prop" class="tl-prop" hidden>An outcome is proposed</span><span id="tl-c-acts"></span></div><div id="tl-c-ready"></div><div id="tl-c-spot"></div><div id="tl-c-chip"></div><div class="tl-reply">${compoundBox({ key: '', field: '<textarea id="tl-c-text" rows="1" placeholder="Message"></textarea>', button: '<button type="button" data-tl-send>Send</button>' })}</div><div class="row-inline"><span class="small dim" id="tl-c-bytes"></span><span class="grow"></span><span class="err" id="e-tl"></span></div></div>`;
// The card's head: its subject as one card (sjCard, kit-717), or with no subject one plain line (its title, the note).
// Every value escaped: a subject's text is data, the log's (or, in a later kit's viewers, the page's).
export function tlCtx(s: Loose, title: Loose, note: Loose) {
  // inside a question's view the view's own card is above
  if (tlEl('tl-card')?.parentElement?.classList.contains('qv-chat-slot')) return '';
  const th = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) ?? null : null;
  // kit-761: a thread that took what a reply made as its subject says what it was first about, under the new subject's card
  const f = th?.made ? th.first_subject : undefined;
  // its title is still the first subject's, so the card's "changed since" (title against the new subject's) means nothing
  if (th?.made) note = String(note ?? '').split(' · ').filter((x: Loose) => x !== 'changed since').join(' · ');
  const was = f === undefined ? '' : `<div class="tl-ctx-was small muted">First about: ${!f ? 'nothing in particular' : f.kind === 'item' && typeof f.ref === 'string' && f.ref.includes(':') ? tlRef(f.ref) : esc(String(f.quote || f.view || f.kind || ''))}</div>`;
  if (s) return sjCard(s, th, { note, fallback: title }) + was;
  return `<div class="tl-ctx tl-ctx-line"><i class="icon-message-circle" aria-hidden="true"></i><b>${esc(title)}</b><span class="muted small">no subject${note ? ` · ${esc(note)}` : ''}</span></div>`;
}
// What a supervisor turn did, as links: "Goal Launch checkout", "Ticket …", "Act open it".
export function tlRef(r: Loose) {
  const i = r.indexOf(':');
  const k = r.slice(0, i), id = r.slice(i + 1);
  const links = { goal: () => glink(id), ticket: () => tlink(id), question: () => qlink(id), decision: () => dlink(id), act: () => `<a class="linkish" href="#act/${encodeURIComponent(id)}">open it</a>`, problem: () => `<a class="linkish" href="#problem/${encodeURIComponent(id)}">open it</a>`, lesson: () => `<a class="linkish" href="#lesson/${encodeURIComponent(id)}">open it</a>`, artifact: () => `<a class="linkish" href="#artifact/main/${encodeURIComponent(id)}">${esc(id)}</a>` };
  // a ref's kind is the log's: own keys only, so "constructor:x" is just shown, not called
  const a = Object.hasOwn(links, k) ? (links as Loose)[k] : null;
  return `<span class="tl-ref"><span class="muted">${esc(words(k))}</span> ${a ? a() : `<code>${esc(id)}</code>`}</span>`;
}
// A question asked in the thread: the Inbox's own card while it is open there (from /api/data),
// answered from either place once; once it isn't open, its answer. A review or a secret is answered
// in the Inbox, where its page or its form is: two forms that post values is one too many.
// A question as /api/data has it once it isn't open (only its 80 newest such: ooda.answered), or
// nothing: answered elsewhere (the terminal, another tab), the page's data can say so before the
// card's read of the threads does.
export const dataAnswered = (id: Loose) => ((shell.DATA as Loose)?.ooda?.answered || []).find((x: Loose) => x.id === id);
// A read lands only if none begun after it has landed already: a poll begun before a send can
// answer after the send's own read, and would put back the threads as they were. Any newer answer
// lands, so reads slower than the polls still bring the threads in.
export async function tlRefresh() {
  const n = ++threadsPanelState.TL.seq;
  try {
    // a request that hangs gives up, so the card's poll (one at a time) isn't stopped for good
    const r = await fetch('/api/threads', { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return;
    const j = await r.json();
    if (n <= threadsPanelState.TL.have) return;
    threadsPanelState.TL.raw = j.threads || [];
    tlRelay();
    threadsPanelState.TL.pane = !!j.supervisor?.pane;
    (threadsPanelState.TL as Loose).sup = { checked: typeof j.supervisor?.checked === 'string' ? j.supervisor.checked : null, undelivered: Array.isArray(j.supervisor?.undelivered) ? j.supervisor.undelivered : [] };
    // the sessions holding a thread's newest turn, for the card's line: a map, else none
    (threadsPanelState.TL as Loose).working = j.working && typeof j.working === 'object' && !Array.isArray(j.working) ? j.working : {};
    // IT-2: each open thread's own session's state (the badge), null with owner_sessions off; null too until kit-1769
    // draws it (tlSessions)
    threadsPanelState.TL.sessions = tlSessions(j.sessions && typeof j.sessions === 'object' && !Array.isArray(j.sessions) ? j.sessions : null);
    // the page's global, as index.html calls it: expose() registers it and a test may wrap it (compat.ts), as
    // artifact-notes-viewer A28 wraps askSet
    (window as Loose).askSet(j.supervisor?.question);
    // the workers' and planners' sessions at a permission prompt: red questions, answered in their terminals
    threadsPanelState.TL.prompts = Array.isArray(j.supervisor?.prompts) ? j.supervisor.prompts.filter((x: Loose) => x && typeof x.window === 'string') : [];
    if (shell.INBOX_D) inboxTitle(shell.INBOX_D);
    const first = !threadsPanelState.TL.have;
    threadsPanelState.TL.have = n;
    // the threads as read now, to the hub that frames this page (its first read can't before: TL.have was 0)
    hubCountsPost();
    // the first read, or one that brings in a t the route named before the threads had it: the Threads part of
    // the route runs again, now that the t can be decided (spec §2.5)
    if (first || (threadState.TH.t && threadState.TH.opened !== threadState.TH.t && threadsPanelState.TL.threads.some((x: Loose) => x.id === threadState.TH.t)) || (threadState.TH.ask && threadState.TH.t === threadState.TH.ask.t && n > threadState.TH.ask.seq)) thRoute();
  } catch { return; }
  tlDraw();
  thAdopt();
}
// A new thread's first Send still on its way (its command not answered: the thread's session starting, its setup
// running) while the server's threads already show the thread, its owner's turn naming this Send's id: the page takes
// the server's id now, as the answer would (p.adopt), so it is one row, never a pending one beside it.
function tlAdoptStarted() {
  for (const p of threadsPanelState.TL.pend as Loose[]) {
    // a new thread's Send (p.adopt), not yet named
    if (!p.adopt || p.real) continue;
    const t = (threadsPanelState.TL.raw as Loose[]).find((x: Loose) => x.turns.some((u: Loose) => u.by === 'owner' && u.client === p.client));
    if (t) p.adopt(t.id);
  }
}
// The threads drawn: the server's, with the owner's pending presses laid over them; a press the
// server's threads show is dropped.
export function tlRelay() {
  tlAdoptStarted();
  threadsPanelState.TL.pend = threadsPanelState.TL.pend.filter((p: Loose) => !(p.confirmed && tLanded(threadsPanelState.TL.raw, p)));
  threadsPanelState.TL.threads = tOverlay(threadsPanelState.TL.raw, threadsPanelState.TL.pend);
}
// Closed: the card a #talk/ entry opened (the route's own) lets its entry go as a peek does
// (closeTarget): Back to the page the link was clicked on when this visit pushed it, else replaced by
// the subject's page head; so the same link opens it again. A card opened from outside a route (a pin,
// the dock), even over a #talk/ entry, closes in place. A viewer tab, which never routes, drops the hash.
export function tlClose() {
  const own = threadsPanelState.TL.route !== null && threadsPanelState.TL.route === threadsPanelState.TL.open;
  // the route's thread (t in the page head in force): closing it takes t away, a new entry (kit-89 spec §2.5)
  const routed = !!threadState.TH.t && threadState.TH.t === threadsPanelState.TL.open && !location.hash.startsWith('#talk/');
  threadsPanelState.TL.open = null;
  threadsPanelState.TL.draft = null;
  threadsPanelState.TL.resolving = false;
  threadsPanelState.TL.route = null;
  tlDraw();
  if (routed) return void thGo({ th: threadState.TH.th, t: null });
  if (!location.hash.startsWith('#talk/')) return;
  if (viewer()) return void replaceEntry(history.state, '', `${location.pathname}${location.search}`);
  if (!own) return;
  const c = closeTarget(history.state);
  // in place: the page head under it without the card's t (kit-89 spec §2.5), so the same link opens it again
  if ((c as Loose).go) history.go((c as Loose).go); else goHead(thWithout((c as Loose).replace), { replace: true });
}
export async function tlOpen(id: Loose, go: Loose = true) {
  if (!threadsPanelState.TL.threads.some((x: Loose) => x.id === id)) await tlRefresh();
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id);
  if (!t) return;
  // a thread with no subject drawn opens in the panel, by the route (kit-89 spec §2.4)
  if (tlInPanel(t)) return void thGo({ th: threadState.TH.th || 'open', t: id });
  threadsPanelState.TL.draft = null;
  threadsPanelState.TL.open = id;
  threadsPanelState.TL.route = null;
  threadsPanelState.TL.openAt = -1;
  threadsPanelState.TL.resolving = false;
  if (go) tlGoTo(t.subject);
  tlDraw();
}
// How many of the owner's turns with these words the thread will have before this one: those the
// server shows, and those still on their way.
export const tHad = (t: Loose, text: Loose) => t.turns.filter((u: Loose) => u.by === 'owner' && u.text === text && !u.pending).length + threadsPanelState.TL.pend.filter((x: Loose) => !x.confirmed && x.turn?.text === text && tPendId(x) === t.id).length;
export function tCounts(threads: Loose) {
  const c = { open: 0, you: 0, ready: 0, wait: 0, with: 0 };
  // an artifact note's round counts once (kit-939, kit-938's rule): its most pressing state, ready over you over wait over with
  const rounds = new Map();
  for (const t of threads) {
    if (t.status !== 'open') continue;
    const k = nrKey(t), s = tState(t);
    // a News thread (kit-819) is in no count
    if (s === 'news') continue;
    if (!k) { c.open++; (c as Loose)[s]++; continue; }
    const was = rounds.get(k);
    if (!was || NR_ORDER[s] < NR_ORDER[was]) rounds.set(k, s);
  }
  for (const s of rounds.values()) { c.open++; (c as Loose)[s]++; }
  return c;
}
// An item subject no longer drawn anywhere, or a Settings or Efficiency row that isn't.
export const thGone = (t: Loose) => (t.subject?.kind === 'item' && !tlHome(t.subject)) || tlRowOf(t.subject)?.el === null;
// A row: one button. Its mark (open only), where its subject is with its pin's number (an open thread whose
// subject is drawn), the time since, and its title. No line under it (spec §2.3). In the Inbox feed (kit-713, feed:
// feedThread's), also its key, the kind "Thread", one line under the title (ask: the blue "Asks you" line), an open
// ask's thread marked the owner's move; a resolved one has no mark, as without it.
export function thRow(t: Loose, nums: Loose, feed: { st?: ReturnType<typeof tState>; line?: string; ask?: boolean } | null = null) {
  // an artifact note (kit-939): its round's one row, in every list, drawn for the note that stands for it; nothing for
  // the others (NR_NONE, which feedRows leaves out)
  const nr = nrKey(t) ? nrOf(t) : null;
  if (nr) { const lead = nrLead(nr, t.status); return lead?.id === t.id ? nrRow(nr, lead, feed) : NR_NONE; }
  const st = t.status === 'open' ? (feed?.st ?? tState(t)) : null;
  const [cls, mw] = (st ? TH_MARK[st] : []) as Loose;
  const note = t.subject?.kind === 'artifact' && typeof tNoteState === 'function' ? tNoteState(t) : null;
  const wth = t.with ?? t.handed?.to;
  const words = st === 'with' && wth ? `With ${wth}` : mw;
  const mark = !st ? '' : st === 'ready' ? `<i class="th-st ok icon-check" role="img" aria-label="${words}" title="${words}"></i>` : `<span class="th-st ${cls}" role="img" aria-label="${words}" title="${words}"></span>`;
  const gone = thGone(t);
  const n = st && !gone ? nums.get(t.id) : null;
  // a thread the supervisor started (kit-108) says so first
  const where = [st === 'news' ? 'News' : t.started_by === 'supervisor' ? 'From the supervisor' : '', t.subject ? `${tWhere(t.subject)}${gone ? ' · subject gone' : ''}` : '', note === 'open' ? 'Open · not handed over yet' : note === 'with' && wth ? `With ${wth}` : ''].filter(Boolean).join(' · ');
  const on = threadsPanelState.TL.open === t.id;
  // a note on an artifact to check (kit-145): what it waits for, its picture and Show me, beside the row's button
  const toCheck = t.subject?.kind === 'artifact' && tNoteState(t) === 'check' ? `<div class="th-check"><span class="badge">to check</span><span class="grow"></span>${tShot(t, true)}${(avShowMe as Loose).to(t) ? `<button type="button" class="ghost" data-tl-show="${esc(t.id)}">Show me</button>` : ''}</div>` : '';
  const kind = feed ? '<span class="k k-thread">Thread</span>' : '';
  const line = feed?.line ? `<span class="th-last${feed.ask ? ' ask' : ''}">${esc(feed.line)}</span>` : '';
  const at = feed && !st ? t.resolved_at : t.activity_at;
  // the feed's chips open the subject's peek; the Threads and Resolved lists' rows open the thread (task-3 F1)
  const pk = feed && t.subject ? sjPeek(t.subject, t) : null;
  return `<li><button type="button" class="th-row${st ? ` st-${st}` : ''}${feed && !st ? ' done' : ''}${on ? ' on' : ''}"${feed ? ` data-feed="thread:${esc(t.id)}"` : ''} data-tl-open="${esc(t.id)}"${on ? ' aria-current="true"' : ''}>${mark}<span class="th-s">${n ? `<span class="pinchip">${n}</span>` : ''}${kind}<span class="th-where${feed ? ' sj-chip' : ''}"${pk ? ` data-sj-peek="${esc(pk)}"` : ''}>${esc(where)}</span></span><span class="th-tm">${esc(thAgo(at))}</span><span class="th-w">${esc(t.title)}</span>${line}</button>${toCheck}</li>`;
}
// The threads list, under the Inbox filter's Threads or Resolved (kit-712): what the terminal asks (#ask-threads,
// askDraw's), then every open thread, newest activity first, or (th=resolved) the last 50 resolved, newest first.
export function thListHtml() {
  // a thread shown in the panel: in place of the filter and the list, the back arrow and its title (the card
  // itself is in #th-card-slot, which no pane draw touches)
  const cur = thCurrent();
  if (cur) return `<div class="th-back"><button type="button" class="ghost icon-btn" data-tl-back aria-label="Back to the threads" title="Back to the threads"><i class="icon-arrow-left" aria-hidden="true"></i></button><span class="th-bt">${esc(cur.title)}</span>${cur.id && !String(cur.id).startsWith('pending-') ? copyLinkButton('thread', { icon: true }) : ''}</div>`;
  const rows = threadState.TH.th === 'resolved'
    ? threadsPanelState.TL.threads.filter((t: Loose) => t.status === 'resolved').sort((a: Loose, b: Loose) => (b.resolved_at || '').localeCompare(a.resolved_at || '')).slice(0, 50)
    : threadsPanelState.TL.threads.filter((t: Loose) => t.status === 'open').sort((a: Loose, b: Loose) => b.activity_at.localeCompare(a.activity_at));
  const nums = new Map(tPins(threadsPanelState.TL.threads).flatMap((g: Loose) => g.ids.map((id: Loose) => [id, g.n])));
  // a round's other notes draw nothing (NR_NONE): a list of only those is empty
  const drawn = rows.map((t: Loose) => thRow(t, nums));
  const body = !threadsPanelState.TL.have ? '<p class="empty">Reading the threads…</p>'
    : drawn.some((h: Loose) => h !== NR_NONE) ? `<ul class="thread-list" id="tl-list">${drawn.join('')}</ul>`
    : empty('None');
  return `<div id="ask-threads"></div>${body}`;
}
// The button: its thread count (none with no open thread) and its words, each written only when it changed,
// so a press on it survives every poll. #tt-peek copies its content, label and title.
export function thButton() {
  const tt = document.querySelector('.pagebar .tt');
  if (!tt) return;
  const b = tButton(tCounts(threadsPanelState.TL.threads));
  let n = tt.querySelector('.n.th');
  if (!b.cls) n?.remove();
  else {
    if (!n) { n = document.createElement('span'); tt.append(n); }
    const cls = `n th ${b.cls}`;
    if (n.className !== cls) n.className = cls;
    if (n.textContent !== String(b.n)) n.textContent = String(b.n);
  }
  // the red count's number (inboxCount), so the name says what the button shows
  const q = inboxCount();
  const parts = [...(q ? [`${q} open question${q === 1 ? '' : 's'}`] : []), ...(b.label ? [b.label] : [])];
  const label = parts.length ? `Inbox: ${parts.join(', ')}` : 'Inbox';
  const title = b.title || 'Open questions';
  if (tt.getAttribute('aria-label') !== label) tt.setAttribute('aria-label', label);
  if (tt.getAttribute('title') !== title) tt.setAttribute('title', title);
}
// The button, the tabs and the pane. A change of view (view: the route, a control in the panel) draws the
// tabs and the pane at once; a refresh (a poll, the 10 s render, a count) writes each only when its HTML
// changed and nothing in it is focused or pressed (tlHeld), so a focus or a press survives it.
export function thDraw({ view = false }: Loose = {}) {
  thButton();
  const tabs = $('th-tabs'), pane = $('th-pane');
  if (!tabs || !pane) return;
  // th=supervisor and shell select Terminal (hidden while termTabsOff: a View person's refusal; then Inbox), anything
  // else, none included, Inbox (panelTab)
  const off = termTabsOff();
  const sel = panelTab(threadState.TH.th);
  const list = threadsTabs.list().filter((t: Loose) => !(off && t.id === 'terminal'));
  // the Inbox tab's counts (q · t, panelPair) in its button, before the compare: a count change redraws the bar
  const pair = panelPair(panelNow());
  const th = tabBar({ tabs: list, selected: sel, panel: 'th-body' }).replace(/(<button [^>]*data-tab="inbox"[^>]*>[^<]*)<\/button>/, (m: Loose, a: Loose) => (pair ? `${a} ${pair}</button>` : m));
  if (th !== threadState.TH.tabs && (view || !tlHeld(tabs))) { threadState.TH.tabs = th; tabs.innerHTML = th; }
  // #th-body is the bar's tab panel (index.html at 0c02144e), labelled by the chosen tab
  const body = $('th-body'), lab = `tab-th-body-${tabSelected(list, sel)}`;
  if (body && body.getAttribute('aria-labelledby') !== lab) body.setAttribute('aria-labelledby', lab);
  // the card open as the route has it, before the pane that shows its Back (only where the feed shows, as feedDraw)
  if (sel === 'inbox' && threadState.TH.th) feedSync();
  // the pane by its tab, its th and its HTML (the box Terminal moves in isn't HTML), so any change of th redraws it
  let html = '';
  try { html = sel === 'terminal' ? termBarHtml(threadState.TH.th) : inboxPaneHtml(); } catch (e) { console.error(e); html = `error: ${e}`; }
  // (and This thread's by the thread it shows: another thread's card moves it, IT-2)
  const key = `${sel}:${threadState.TH.th}:${threadState.TH.th === 'session' ? (TERM as Loose).sessionT : ''}:${html}`;
  // a tab whose render throws (kit-739): the pane left empty and an error flash under the Threads head (in the page
  // zone while the sidebar is beside the page), whose Retry draws it again; a tab drawn clears it
  if (key !== threadState.TH.pane && (view || !tlHeld(pane))) {
    threadState.TH.pane = key;
    const drawn = (threadsTabs as Loose).render(sel, pane, { onError: (m: Loose) => {
      pane.innerHTML = '';
      (window as Loose).flash({ key: `tab-draw:${sel}`, tone: 'error', clears: 'fix', at: 'threads', text: m, action: { label: 'Retry', run: () => { threadState.TH.pane = null; thDraw({ view: true }); } } });
    } });
    if (drawn) (window as Loose).unflash('tab-draw:*');
    askDraw();
  }
  // a thread or a + draft shown in the panel wins on any filter: the card slot, not the Inbox
  const cur = sel === 'inbox' && !!thCurrent(), f = panelFilter(threadState.TH.th);
  // the Inbox (its feed, kit-713): shown on every filter while the panel is open (a closed panel keeps its boxes,
  // kit-100 spec §2.2), with no thread in the panel
  const inbox = $('th-inbox'), noInbox = !threadState.TH.th || sel !== 'inbox' || cur || !f || !!viewer(); // never in /view/: no data, its pane says where to go
  // shown or hidden, the pins and a floating card on its cards placed again (kit-100 spec §2.6)
  if (inbox && inbox.hidden !== noInbox) { inbox.hidden = noInbox; tlReplace(); }
  // the in-panel card over any filter; never beside a terminal: a + draft left there waits, hidden
  const slot = $('th-card-slot'), noSlot = sel !== 'inbox' || !cur;
  if (slot && slot.hidden !== noSlot) slot.hidden = noSlot;
  // the feed's rows and cards (kit-713); back from an item, the feed where it was (feedBack)
  if (!noInbox) { feedDraw(view); if (view) feedBack(); }
  // the terminal follows: polling only the one shown, Wide and the hidden + (kit-614)
  termSync(sel === 'terminal' ? threadState.TH.th : null);
  inboxMark();
}
// The page head in force: the entry's own (under a p head, that head without p: dashboard-shell §7), or under a link
// head (the viewer, a preview, a review, talk/, a legacy head) the page head under it, history.state.page.
export function thHead() {
  const p = parseHead(location.hash, SHELL_ROUTES);
  if (p.link === undefined && !p.legacy) return headFor({ page: p.page, state: { ...p.state, p: undefined } } as Loose);
  return typeof history.state?.page === 'string' ? history.state.page : '#overview';
}
// TH as the page head in force has it. A head thGo writes (a card's ×: a new entry) is in force at once, but routed
// only when its hashchange runs, a task later: a press in between (input comes first under load)
// would act on the entry before it, keeping, say, the t of a floating card just closed. Routed now, if so; the
// hashchange's route then finds it done.
// Only the entry thGo itself just wrote and the router hasn't routed yet (TH_FRESH, read on its popstate, says not
// fresh; route clears it): any other new entry (a nav link, a typed head) is the router's to route first, as it reads
// freshness and brings back the remembered panel (final-4 F4-1).
export function thSync() {
  if (viewer() || !dataState.TH_FRESH || dataState.TH_FRESH.hash !== location.hash || dataState.TH_FRESH.fresh) return;
  const s = (parseHead(thHead(), SHELL_ROUTES) as Loose).state ?? {};
  if ((threadState.TH_LISTS.includes(s.th) ? s.th : null) !== threadState.TH.th || (typeof s.t === 'string' ? s.t : null) !== threadState.TH.t) thRoute();
}
// A Threads change: the page head in force with th and t set (none: closed). On a page head a new entry
// (the router draws it); under a link head the stamp's page changed in place (withPage), the link left open,
// and the panel drawn. t left out: a floating thread's t is kept (its card is beside the page, not in the
// panel), an in-panel one's dropped. focus: a press in the panel or on the Inbox button, so the focus follows
// the change (or the kind of place to put it: 'composer'). i (kit-715): left out, the head's i is kept; null drops it;
// a question's id sets it (its view). replace: on a page head, the entry changed in place (an Inbox road), not a new one.
export function thGo({ th = null, t, i, focus = false, replace = false }: Loose = {}) {
  // a pending Inbox road's target is inboxGo's own: any Threads change drops it (inboxGo sets its own after)
  INBOX_AT = null;
  thSync();
  if (t === undefined) t = threadState.TH.t && !thInPanelId(threadState.TH.t) ? threadState.TH.t : null;
  const leaving = !t && !!threadState.TH.t && thInPanelId(threadState.TH.t);
  threadState.TH.focus = typeof focus === 'string' ? focus : !focus ? null : !th ? 'inbox' : t && thInPanelId(t) ? 'back' : leaving ? 'row' : threadState.TH.th ? 'thf' : 'tab';
  threadState.TH.focusRow = threadState.TH.t;
  // the /view/ tab has no routes: the panel's state is in memory (spec §2.8)
  if (viewer()) { threadState.TH.th = th; threadState.TH.t = th ? t : null; if (i !== undefined) threadState.TH.i = th ? i : null; return void thRouted(); }
  const head = thHead();
  const p = parseHead(head, SHELL_ROUTES);
  const state = { ...(p as Loose).state };
  delete state.th;
  delete state.t;
  if (th) state.th = th;
  if (t) state.t = t;
  if (i !== undefined) { delete state.i; if (i) state.i = i; }
  // u is a turn of t (kit-270): another t, or none, drops it; the same t keeps it
  if ((state.t || null) !== ((p as Loose).state.t || null)) delete state.u;
  // the head carries i only with th=inbox or th=questions (dashboard-shell §6): any other th, or none (the panel
  // closed), drops it
  if (state.th !== 'inbox' && state.th !== 'questions') delete state.i;
  const next = headFor({ page: (p as Loose).page, state });
  if (next === head) return void thRoute();
  const at = parseHead(location.hash, SHELL_ROUTES);
  // under a p head (an open peek) the change is in place, p kept: no entry (dashboard-shell §7)
  if (at.link === undefined && !at.legacy && (at as Loose).state.p !== undefined) { thReplace(next); return void thRoute(); }
  if (at.link !== undefined || at.legacy) {
    // under a talk/ head a change of t replaces the talk/ entry with the page head (stamped): one card, one thread
    if (location.hash.startsWith('#talk/') && (t || null) !== ((p as Loose).state.t || null)) return void goHead(next, { replace: true });
    replaceEntry(withPage(history.state, next), '', location.href);
    dataState.HERE = history.state;
    return void thRoute();
  }
  if (replace) return void goHead(next, { replace: true });
  dataState.TH_MADE = next;
  goHead(next);
}
// The router's part (kit-89 spec §2.5): the page head in force decided (bad values dropped, an unknown t dropped,
// th=open added for an in-panel t), the panel drawn from it as a change of view, then remembered. The first read
// of the threads runs this again (never the whole route), so what needs the threads waits for them.
export function thRoute() {
  if (viewer()) return;
  thDecide();
  const p = parseHead(thHead(), SHELL_ROUTES);
  threadState.TH.th = threadState.TH_LISTS.includes((p as Loose).state?.th) ? (p as Loose).state.th : null;
  threadState.TH.t = typeof (p as Loose).state?.t === 'string' ? (p as Loose).state.t : null;
  threadState.TH.i = typeof (p as Loose).state?.i === 'string' ? (p as Loose).state.i : null;
  thRouted();
  thStore();
}
// The threads and the page are read: whether a t is known, in the panel or floating, can be decided.
export const thReady = () => threadsPanelState.TL.have > 0 && !!shell.DATA;
// The page head in force changed in place, stamped: the entry's own head (hash and stamp; under a p head the hash
// next with that p, last, and the stamp's page next, without it), or under a link head the page under it
// (withPage), the link left as it is.
export function thReplace(next: Loose) {
  const at = parseHead(location.hash, SHELL_ROUTES);
  if (at.link === undefined && !at.legacy && (at as Loose).state.p !== undefined) {
    const n: Loose = parseHead(next, SHELL_ROUTES);
    replaceEntry(withPage(history.state, next), '', headFor({ page: n.page, state: { ...n.state, p: (at as Loose).state.p } }));
  } else if (at.link === undefined && !at.legacy) replaceEntry(withPage(history.state, next), '', next);
  else replaceEntry(withPage(history.state, next), '');
  dataState.HERE = history.state;
}
// A t the threads don't have is unknown only once a read begun after it was named has landed (a thread made a
// moment ago may not be in the last one): until then it is kept, and the read asked for.
export function thUnknown(t: Loose) {
  if (!threadState.TH.ask || threadState.TH.ask.t !== t) { threadState.TH.ask = { t, seq: threadsPanelState.TL.seq }; tlRefresh(); return false; }
  return threadsPanelState.TL.have > threadState.TH.ask.seq;
}
export function thDecide() {
  const head = thHead();
  const p = parseHead(head, SHELL_ROUTES);
  if (p.link !== undefined || p.legacy) return;
  const s = { ...p.state };
  // bad values (the block's parseHead keeps any): th open or resolved, t a thread id; an empty one is a value (th=,
  // the panel closed; t=, no thread: dashboard-shell §8's pinned form) and stays as written
  if (s.th !== undefined && s.th !== '' && !threadState.TH_LISTS.includes((s.th as Loose))) delete s.th;
  if (s.t !== undefined && s.t !== '' && !TH_ID.test((s.t as Loose))) delete s.t;
  // th=supervisor and th=shell exclude t and u (dashboard-shell@3, th): the panel shows the terminal, not a thread
  if (isTermTab(s.th)) { delete s.t; delete s.u; }
  // u is a turn of t (dashboard-shell@5 §6, kit-270): with no t (or an empty one) it names nothing, and is dropped
  if (s.u !== undefined && !s.t) delete s.u;
  // a t named before the first read: that read decides it
  if (s.t && !threadsPanelState.TL.have && threadState.TH.ask?.t !== s.t) threadState.TH.ask = { t: s.t, seq: 0 };
  if (s.t && thReady()) {
    const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === s.t);
    // an in-panel t is shown over the Inbox filter it was opened on (kit-713: th stays the filter's value); with none, All
    if (t) { threadState.TH.ask = null; if (!s.th && tlInPanel(t)) s.th = 'inbox'; }
    else if (thUnknown(s.t)) { threadState.TH.ask = null; delete s.t; }
  }
  // a t that is an open question's own thread comes with that question's i (dashboard-shell@5 (b), kit-715), and with
  // th=inbox when its th isn't one i is kept with: its chat is drawn inside the view
  const qt = s.t && thReady() ? threadsPanelState.TL.threads.find((x: Loose) => x.id === s.t) : null, qid = qt ? qvOf(qt) : null;
  if (qid) { if (s.th !== 'inbox' && s.th !== 'questions') s.th = 'inbox'; s.i = qid; }
  // i only beside the Inbox's th (as parseHead keeps it), and once the threads and the data the Inbox draws are read:
  // an i the Inbox has no card for (answered, defaulted or withdrawn since, a lesson decided, or no id at all) becomes
  // that record's peek, p=lesson/<id> for a k-…, else p=q/<id> (dashboard-shell@5); a question whose answer is posting
  // here (ANSWERED) keeps it, so a refusal shows its view again; one answered on this page (ANSWERED_HERE) leaves with no
  // peek, once: the answer is on screen where it was given, and a peek would cover the panel it was given in; a later
  // head with its i (a link, or Back) is an old link, and becomes its peek
  if (s.i !== undefined && s.th !== 'inbox' && s.th !== 'questions') delete s.i;
  // Under a link head (talk/, review/, a legacy head) the head in force is the stamp's page, which never holds p
  // (dashboard-shell §7): there the i is dropped alone, the link left on screen (task-5-2 F1)
  const at = parseHead(location.hash, SHELL_ROUTES), link = at.link !== undefined || !!at.legacy;
  let peek = false;
  if (s.i !== undefined && thReady() && FEED.d && !inboxCardOf(s.i) && !attachmentsState.ANSWERED.has(s.i)) {
    if (s.i && !link && !ANSWERED_HERE.has(s.i)) { s.p = `${s.i.startsWith('k-') ? 'lesson' : 'q'}/${s.i}`; peek = true; }
    ANSWERED_HERE.delete(s.i);
    delete s.i;
  }
  const next = headFor({ page: p.page, state: s });
  if (next === head) return;
  // the peek's head on a page head is stamped as a cold p head is (dashboard-shell §7: its page the head without p,
  // depth 1, not opened here), so closing the peek leaves it for that page; then routed, so the peek opens. thDecide
  // runs inside a route (thRoute), so that route is deferred, once, and dropped if the hash moves meanwhile; the head
  // it routes has no i, so it makes no other
  if (peek) {
    replaceEntry(stampFor({ hash: next, state: null }, dataState.HERE, true, SHELL_ROUTES), '', next);
    dataState.HERE = history.state;
    queueMicrotask(() => { if (location.hash === next) route(); });
  } else thReplace(next);
}
// Remembered (devteam.threads.open): th, and t with it only for a thread shown in the panel; nothing while the
// threads are unread or the t is still being asked about. A throwing store does nothing.
export function thStore() {
  if (!thReady() || (threadState.TH.t && threadState.TH.ask?.t === threadState.TH.t)) return;
  try {
    if (!threadState.TH.th) return void localStorage.removeItem(THREADS_KEY);
    const v = { th: threadState.TH.th };
    if (threadState.TH.t && thInPanelId(threadState.TH.t)) (v as Loose).t = threadState.TH.t;
    localStorage.setItem(THREADS_KEY, JSON.stringify(v));
  } catch {}
}
export function thStored() {
  let v: Loose;
  try { v = JSON.parse(localStorage.getItem(THREADS_KEY) || 'null'); } catch { return null; }
  if (!v || typeof v !== 'object' || !threadState.TH_LISTS.includes(v.th)) return null;
  return typeof v.t === 'string' && TH_ID.test(v.t) ? { th: v.th, t: v.t } : { th: v.th };
}
// A fresh entry (a cold load, a nav click, a link) whose page head in force carries neither th nor t: the
// remembered keys written into it (a page head's hash; under a link head, the page under it). A head with p or u (a
// peek link, legacy or canonical, or a turn link) opens with exactly the panel it names (dashboard-shell §8).
export function thRemember() {
  if (viewer()) return;
  const at: Loose = parseHead(location.hash, SHELL_ROUTES);
  if (at.state?.p !== undefined || at.state?.u !== undefined) return;
  const head = thHead();
  const p = parseHead(head, SHELL_ROUTES);
  if (p.link !== undefined || p.legacy || p.state.th !== undefined || p.state.t !== undefined) return;
  const v = thStored();
  if (v) thReplace(headFor({ page: p.page, state: { ...p.state, ...v } }));
}
// Read before an entry is stamped (the router, and popstate, which comes first): an entry with no state is fresh
// unless it is the one thGo just made.
// A page head without its t.
export function thWithout(head: Loose) {
  const p = parseHead(head, SHELL_ROUTES);
  if (p.link !== undefined || p.legacy || p.state.t === undefined) return head;
  const s = { ...p.state };
  delete s.t;
  return headFor({ page: p.page, state: s });
}
export function thFreshness() {
  if (history.state && typeof history.state.page === 'string') return;
  dataState.TH_FRESH = { hash: location.hash, fresh: !(dataState.TH_MADE !== null && location.hash === dataState.TH_MADE) };
  dataState.TH_MADE = null;
}
// A peek closed by going back: the entry below shows the panel as it was under the peek, stamped: its th, t and i, each
// as the page under the peek has it or left out where that has none (a question's view opened, or closed, while the
// peek was open).
export function thCarry(page: Loose) {
  const head = thHead();
  const p = parseHead(head, SHELL_ROUTES), c = parseHead(page, SHELL_ROUTES);
  if (p.link !== undefined || p.legacy || c.link !== undefined || c.legacy || p.page !== c.page) return;
  const s = { ...p.state };
  delete s.th;
  delete s.t;
  delete s.i;
  if (c.state.th !== undefined) s.th = c.state.th;
  if (c.state.t !== undefined) s.t = c.state.t;
  if (c.state.i !== undefined) s.i = c.state.i;
  const next = headFor({ page: p.page, state: s });
  if (next !== head) thReplace(next);
}
// TH as the route has it: its thread opened (or the one it opened closed), then the panel drawn.
export function thRouted() {
  const open = threadsPanelState.TL.open, draft = threadsPanelState.TL.draft;
  thApply();
  if (threadsPanelState.TL.open !== open || threadsPanelState.TL.draft !== draft) { tlMarkRow(); tlCard(); tlPins(); }
  thShow();
  // an Inbox road's target, once its tab shows (kit-100 spec §2.4)
  inboxAt();
  // a lesson's i (kit-270): its card opened as its row opens it (feedOpen), once for that i, so a row opened after it
  // keeps its place. A lesson's card id is k-<its id>, and its id is k-… (inboxCardOf)
  if ((threadState.TH.th === 'inbox' || threadState.TH.th === 'questions') && threadState.TH.i?.startsWith('k-')) {
    const c = (threadState.TH as Loose).lesson !== threadState.TH.i ? inboxCardOf(threadState.TH.i) : null;
    if (c) { (threadState.TH as Loose).lesson = threadState.TH.i; if (FEED.open !== c.id) feedOpen(c.id); }
  } else (threadState.TH as Loose).lesson = null;
  // the head's u (kit-270): a route that only adds u to the thread open draws nothing, and still marks it
  tlMarkU();
}
// The route's t (kit-89 spec §2.4, §2.5): the thread it names opens, in the panel or floating beside its
// subject; a t gone closes the card it opened (never one a pin or a Shift+click opened). Nothing is decided
// before the first read of the threads (and, on the dashboard, its first data): a t is kept as it is.
export function thApply() {
  if (!threadsPanelState.TL.have || (!shell.DATA && !viewer())) return;
  if (threadState.TH.t) {
    if (!threadsPanelState.TL.threads.some((x: Loose) => x.id === threadState.TH.t)) return;
    // a + draft (or the thread it is becoming) shown over the route's thread stays: only a t this route hasn't
    // opened yet takes its place
    const over = threadState.TH.opened === threadState.TH.t && threadsPanelState.TL.open !== threadState.TH.t && !!thCurrent();
    threadState.TH.opened = threadState.TH.t;
    if (threadsPanelState.TL.open !== threadState.TH.t && !over) { threadsPanelState.TL.draft = null; threadsPanelState.TL.open = threadState.TH.t; threadsPanelState.TL.openAt = -1; threadsPanelState.TL.resolving = false; }
  } else {
    if (threadState.TH.opened && threadsPanelState.TL.open === threadState.TH.opened) { threadsPanelState.TL.open = null; threadsPanelState.TL.resolving = false; }
    threadState.TH.opened = null;
  }
  // a + draft is the panel's: it goes when the panel closes
  if (!threadState.TH.th && !threadsPanelState.TL.open && threadsPanelState.TL.draft && !threadsPanelState.TL.draft.subject) threadsPanelState.TL.draft = null;
}
export function thShow() {
  const moved = document.body.classList.contains('threads-open') !== !!threadState.TH.th;
  const wasIn = $('threads')!.contains(document.activeElement);
  document.body.classList.toggle('threads-open', !!threadState.TH.th);
  // opened, or an Inbox road taken (inboxGo: TH.front), it is over a peek or the viewer already up (final-1 F1, final-2 F2-1)
  if (threadState.TH.th && (moved || threadState.TH.front)) document.body.classList.remove('th-under-peek', 'th-under-av');
  threadState.TH.front = false;
  thDraw({ view: true });
  // the page moved over (at once with no motion): its pins and a floating card placed again; again when its slide ends
  if (moved) { tlPins(); tlCard(); }
  const f = threadState.TH.focus;
  threadState.TH.focus = null;
  const lost = wasIn && !$('threads')!.contains(document.activeElement);
  // a focus left inside a panel that closed goes to the Inbox button the owner can see (spec §2.9)
  if (!threadState.TH.th && (wasIn || $('threads')!.contains(document.activeElement))) thFocus('inbox');
  else if (f && (f !== 'inbox' || !threadState.TH.th)) thFocus(f);
  // a focus the draw took away (a floating row clicked, Back): the current thread's row, else the selected tab (spec §4)
  else if (threadState.TH.th && lost) thFocus('current');
}
// the Inbox tab's cards move with #th-body's scroll and the panel's slide: what sits on them placed again (kit-100 spec §2.6)
// and with the page's scroll while that tab shows: fixed, they don't move with it, but the scrollbar a scroll comes
// with can move the panel (a classic scrollbar narrows the window the panel is fixed to). One placing a frame,
// however many scroll events come in it.
export let TL_REPLACE_RAF = 0;
export const tlReplaceSoon = () => { if (!TL_REPLACE_RAF) TL_REPLACE_RAF = requestAnimationFrame(() => { TL_REPLACE_RAF = 0; tlReplace(); }); };
export function thFocus(kind: Loose) {
  const tab = () => ($('th-tabs')!.querySelector('[role="tab"][aria-selected="true"]') as Loose)?.focus();
  const rowOf = (id: Loose) => (id ? $('th-body')!.querySelector(`[data-tl-open="${CSS.escape(id)}"]`) : null);
  if (kind === 'tab') return void tab();
  if (kind === 'thf') return void ($('th-pane')!.querySelector(`[data-thf="${threadState.TH.th}"]`) as Loose)?.focus();
  if (kind === 'back') return void ($('th-pane')!.querySelector('[data-tl-back]') as Loose)?.focus();
  if (kind === 'composer') return void tlEl('tl-c-text')?.focus();
  if (kind === 'row' || kind === 'current') { const r = rowOf(kind === 'row' ? threadState.TH.focusRow : threadsPanelState.TL.open); return void (r ? (r as Loose).focus({ preventScroll: true }) : tab()); }
  thFocusBack();
}
// Escape with the focus on the page (outside the panel and the card), after the viewer, a review and a peek
// (kit-89 spec §2.9): a floating card closed first (as its ×), then the panel, the focus to the Inbox button.
// Escape typed in a field on the page is the field's.
export function thEscapePage() {
  const ae = document.activeElement;
  if (typingIn(ae) || tlOwn(ae)) return;
  const card = tlEl('tl-card');
  if (card && !card.hidden && card.parentElement?.id === 'tl') return void tlClose();
  if (threadState.TH.th) thGo({ focus: true });
}
// The focus back from the panel: the Inbox button the owner can see (#tt-peek over a peek or the viewer, else .tt),
// else the peek's or the viewer's close (spec §2.9).
export function thFocusBack() {
  const to = [$('tt-peek'), document.querySelector('.pagebar .tt'), $('av-close'), $('drawer-close')].find(thSeen);
  (to as Loose)?.focus();
}
// Panel or floating (kit-89 spec §2.4), by whether the subject is drawn anywhere the dashboard draws, never by
// whether its page is shown: no subject, an item with no element (gone), a page subject whose section doesn't
// exist. In the /view/ tab, also a subject not this stage's (a dashboard item or page, another artifact or
// preview): that tab has no page to go to.
export function tlInPanel(t: Loose) {
  const s = t?.subject;
  if (!s) return true;
  // an open question's own thread is drawn inside that question's view, in the panel (kit-715): it never floats
  if (qvOf(t)) return true;
  // a thread whose home is the Inbox tab floats beside it (kit-100 spec §2.6): no #inbox section exists to judge by
  if (tlInboxHome(t)) return false;
  if (viewer()) return !(s.kind === viewer()!.kind && (s.kind === 'artifact' ? s.slug : s.name) === viewer()!.name);
  if (s.kind === 'item') return !tlHome(s);
  if (s.kind === 'page') { const id = String(s.view ?? '').replace(/^#/, '').split(/[/?]/)[0]; return !document.querySelector(`main section[id="${CSS.escape(id)}"]`) && !Object.hasOwn(SHELL_ROUTES.redirects, id); }
  return false;
}
export const thInPanelId = (id: Loose) => { const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id); return !!t && tlInPanel(t); };
// What the panel shows in place of its list: an in-panel thread open, or a + draft (titled New thread).
export function thCurrent() {
  const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
  // (a question's own thread is its view's, in #th-inbox, which a current thread would hide: kit-715)
  if (t) return tlInPanel(t) && !qvOf(t) ? t : null;
  return !threadsPanelState.TL.open && threadsPanelState.TL.draft && !threadsPanelState.TL.draft.subject ? { id: null, title: 'New thread' } : null;
}
// The back arrow (and Escape in the panel), one press to the list: a + draft (never an entry), or the thread it
// is becoming before the URL has it, let go in place; then the route's in-panel thread, if the + was pressed over
// one, left by a new entry, the focus on its row; else the focus on the selected tab.
export function thBack() {
  // a question, lesson or answered card open from the feed (kit-713): closed in place, the feed as it was
  if (FEED.open && !thCurrent()) {
    // the row's place (FEED.back): the route's draw below puts the focus on its row (feedBack), so the tab takes the
    // focus only when no row did (final-1's task-4 review: Back left the focus on the tab)
    const b: Loose = FEED.back, toRow = () => feedBack() || (!!b && (document.activeElement as Loose)?.dataset?.feed === b.key) || void thFocus('tab');
    // a question's view (kit-715): from its chat side, back to its answer (qvBack: its t dropped, a new entry, the i
    // kept); from its answer side, its i dropped, a new entry, as an in-panel thread's t is; the route's draw puts the
    // focus on the row (feedBack), else thShow on the tab
    if (threadState.TH.i && FEED.open === `q-${threadState.TH.i}`) return void (qvChatting() ? qvBack() : thGo({ th: threadState.TH.th || 'inbox', i: null }));
    // the lesson its i opened (kit-270): closed (feedSync closes only a question's card), its i dropped, a new entry
    if (threadState.TH.i?.startsWith('k-') && FEED.open === inboxCardOf(threadState.TH.i)?.id) { FEED.open = null; return void thGo({ th: threadState.TH.th || 'inbox', i: null }); }
    FEED.open = null; thDraw({ view: true }); toRow(); return;
  }
  // a card that isn't the route's thread, or a + draft with no thread under it (TL.open and TH.t both none; kit-712)
  if (thCurrent() && (threadsPanelState.TL.open !== threadState.TH.t || !threadsPanelState.TL.open)) {
    threadsPanelState.TL.draft = null;
    threadsPanelState.TL.open = null;
    threadsPanelState.TL.resolving = false;
    threadState.TH.adopt = null;
    tlDraw();
  }
  if (threadState.TH.t && thInPanelId(threadState.TH.t)) return void thGo({ th: threadState.TH.th || 'inbox', t: null, focus: true });
  thDraw({ view: true });
  thFocus('tab');
}
// A row: an in-panel thread opens in the pane (a Threads change); a floating one goes to its subject, one new
// entry: its page head (as tlGoTo finds it, the Loop's tab with it) with t and, above 900px, the panel's th,
// then the subject scrolled into view; on an artifact or a preview, the stage as today.
export function thOpenRow(id: Loose) {
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id);
  if (!t) return;
  // a round's row (kit-939): the round's card, never the note's own
  // (not on /view/, which has no stage for it: there the row opens its lead's own card)
  if (!viewer() && nrKey(t) && document.querySelector(`#tl-list [data-nr-row][data-tl-open="${CSS.escape(id)}"]`)) return void nrOpen(nrKey(t));
  // the feed's place, for Back (kit-713), and th the filter's value
  if (tlInPanel(t)) { FEED.back = { filter: threadState.TH.th, scroll: $('th-body')?.scrollTop ?? 0, key: `thread:${id}` }; return void thGo({ th: threadState.TH.th || 'inbox', t: id, focus: true }); }
  const s = t.subject;
  if (viewer() || (s.kind !== 'item' && s.kind !== 'page')) return void tlOpen(id);
  const p = parseHead(subjectHead(s), SHELL_ROUTES);
  const state = { ...(p as Loose).state };
  // a thread whose home is the Inbox keeps its head's th=inbox at every width (kit-100 spec §2.6)
  if (!tlInboxHome(t)) {
    delete state.th;
    if (threadState.TH.th && innerWidth > 900) state.th = threadState.TH.th;
  }
  state.t = id;
  const head = headFor({ page: (p as Loose).page, state });
  if (location.hash !== head) { addEventListener('hashchange', () => tlReveal(s), { once: true }); dataState.TH_MADE = head; location.hash = head; return; }
  thRoute();
  tlReveal(s);
}
// ---- the side panel's two tabs (kit-712, dashboard-shell@4 §5): Inbox with its filter, Terminal with Supervisor | Shell ----
// A head's tab: supervisor and shell Terminal's, unless termTabsOff hides it (then Inbox's); anything else, none
// included, Inbox's.
export function panelTab(th: Loose) {
  return isTermTab(th) && !termTabsOff() ? 'terminal' : 'inbox';
}
// Its filter under Inbox: open read as threads; inbox, questions, threads and resolved as named; none, or a terminal
// tab while Terminal is hidden, All (inbox); a terminal tab shown: none (null).
export function panelFilter(th: Loose) {
  if (th === 'open') return 'threads';
  if (th === 'inbox' || th === 'questions' || th === 'threads' || th === 'resolved') return th;
  return panelTab(th) === 'terminal' ? null : 'inbox';
}
// The Inbox filter: a segmented control (the shell's .seg, role=group), each button setting th; the pressed one is
// panelFilter(TH.th). counts: the Inbox tab's counts, drawn into each label (kit-712 T3); null, plain labels.
export function inboxFilterHtml(counts: Loose = null) {
  const at = panelFilter(threadState.TH.th);
  // All the pair, Questions q, Threads t (the same counts as the tab); Resolved its rows (the feed's, kit-713; in /view/
  // the resolved thread list's, at most 50)
  const done = !counts ? 0 : viewer() ? Math.min(50, threadsPanelState.TL.threads.filter((t: Loose) => t.status === 'resolved').length) : feedRows('resolved').length;
  const n: Loose = counts ? { inbox: panelPair(counts), questions: panelPair(counts, 'q'), threads: panelPair(counts, 't'), resolved: done ? `<span class="n">${done}</span>` : '' } : {};
  const btns = [['inbox', 'All'], ['questions', 'Questions'], ['threads', 'Threads'], ['resolved', 'Resolved']];
  return `<div class="th-filter"><div class="seg" role="group" aria-label="Show">${btns.map(([id, w]: Loose) => `<button type="button" data-thf="${id}" aria-pressed="${id === at}">${w}${n[id] ? ` ${n[id]}` : ''}</button>`).join('')}</div></div>`;
}
// The Inbox tab's counts (kit-712, R2, the design's E3). q: the open questions and the permission prompts (prompts),
// everything that waits on the owner; red when a question is a one-way door (kind or class), else orange, so prompts
// alone are orange. t: the Inbox button's rule (tCounts, tButton) over the threads that are neither about a listed
// question (subject { kind: 'item', ref: 'question:<id>' }) nor asking one (a listed question's thread): those are q's.
export function panelCounts(questions: Loose, threads: Loose, prompts = 0) {
  const ids = new Set(questions.map((q: Loose) => `question:${q.id}`));
  const asking = new Set(questions.map((q: Loose) => q.thread).filter(Boolean));
  const n = questions.length + prompts;
  const door = questions.some((q: Loose) => q.kind === 'one-way-door' || q.class === 'one-way-door');
  const rest = threads.filter((t: Loose) => !(t.subject?.kind === 'item' && ids.has(t.subject.ref)) && !asking.has(t.id));
  return { q: { n, cls: door ? 'red' : n > 0 ? 'orange' : null }, t: tButton(tCounts(rest)) };
}
// The counts as HTML: q, a dot, t (part 'all'); or one of them ('q', 't'). A part with nothing to count is left out,
// and the dot with it; nothing to count at all: ''.
export function panelPair(c: Loose, part = 'all') {
  const q = part !== 't' && c.q.n > 0 ? `<span class="n qt-q ${c.q.cls}">${c.q.n}</span>` : '';
  const t = part !== 'q' && c.t.cls ? `<span class="n th ${c.t.cls}" title="${esc(c.t.title)}">${c.t.n}</span>` : '';
  const both = q && t ? ' <span class="sep-dot">·</span> ' : '';
  return q || t ? `<span class="qt-counts">${q}${both}${t}</span>` : '';
}
// The counts the page shows: the open questions the Inbox counts (INBOX_D ?? DATA, not ANSWERED), the threads and
// the prompts; with no data (the /view/ tab, or before the first read) no q, and t over every open thread.
export function panelNow() {
  const d: Loose = shell.INBOX_D ?? shell.DATA;
  if (!d) return { q: { n: 0, cls: null }, t: tButton(tCounts(threadsPanelState.TL.threads)) };
  return panelCounts((d.questions || []).filter((q: Loose) => !attachmentsState.ANSWERED.has(q.id)), threadsPanelState.TL.threads, promptCount());
}
// Terminal's pane head: Supervisor | Shell, a sub tab bar (role=tablist, arrow keys), each tab with its data-thf hook
// (thFocus('thf') finds it) and its title; then the tab panel the shown one's box is moved into (termRender).
export function termBarHtml(sel: Loose) {
  const tabs = [{ id: 'supervisor', label: 'Supervisor' }, { id: 'shell', label: 'Shell' }, ...((TERM as Loose).sessionT ? [{ id: 'session', label: 'This thread' }] : [])];
  const bar = tabBar({ tabs, selected: sel, panel: 'th-term', size: 'sub' }).replace(/ data-tab="(supervisor|shell|session)"/g, (m: Loose, id: Loose) => ` data-tab="${id}" data-thf="${id}" title="${escHtml((threadState.TH_TITLES as Loose)[id])}"`);
  return `<div class="th-filter th-term-bar">${bar}</div>${tabPanel({ panel: 'th-term', tabs, selected: sel }, '')}`;
}
// The panel's two tabs (kit-712, dashboard-shell@4 §5). Inbox, first: its pane is the filter (All | Questions |
// Threads | Resolved), then on Threads or Resolved the list; on All and Questions #th-inbox, which render() fills,
// shows below it (thDraw), so a throw here can't hide the Inbox. In the /view/ tab (no Inbox data, no render()) All
// and Questions say where to answer (kit-100 spec §2.8). A thread or a + draft shown in the panel: its back row alone.
export function inboxPaneHtml() {
  if (thCurrent()) return thListHtml();
  // a card open from the feed (kit-713): Back, as for a thread
  if (FEED.open && !viewer()) return feedBackHtml();
  const f = panelFilter(threadState.TH.th);
  // the feed is #th-inbox's (kit-713); the /view/ tab, with no Inbox data, keeps the thread list under Threads and Resolved
  const below = !viewer() ? '' : f === 'threads' || f === 'resolved' ? thListHtml() : '<p><a class="linkish" href="/#overview?th=inbox">Answer questions on the dashboard.</a></p>';
  return `${inboxFilterHtml(panelNow())}${below}`;
}
// index.html's top-level `let INBOX_AT` (index.html:10341), read by test/dashboard-inbox-panel.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'INBOX_AT', { get: () => INBOX_AT, set: (v: any) => { INBOX_AT = v; }, configurable: false });
// kit-1469: kit-939's tests call thButton as index.html's top-level function
expose('thButton', thButton);
