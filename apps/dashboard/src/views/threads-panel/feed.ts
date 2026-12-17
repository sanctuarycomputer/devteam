// kit-1116: the Inbox feed (kit-713, 3f3d465a): index.html's qt-feed region, its lines between its markers, exported.
// Its callers are threads-panel's (thDraw, thBack, thOpenRow, inboxAt, the pane and filter HTML) and data's inboxFill
// (through threads-panel's index.tsx). Its three listeners go in bootFeed(), which bootThreadsPanel() runs (APPS.md,
// apps-src@2). FEED stays a module object, outside threadsPanelState; window.FEED is a getter over it (client.tsx).
// kit-1128: kit-715's lines (36c3fc12, index.html:12709-12840): FEED without follow, inboxCardOf, feedSync in place of
// feedFollow, feedDraw's view lines, feedOpen's i; panel.ts and question.ts are read only inside functions.
// kit-1469: kit-939's note rounds (5c67dd9b, index.html:16062-16077): feedRows leaves out a round's other notes
// (NR_NONE); feedRows is a global, as the page's.
// index.html's TL, TH, VIEWER, ANSWERED and REFUSED are threadsPanelState.TL, threadState.TH, viewer() and
// attachmentsState's two maps.
import { pendingLast } from '../../lib/data-inbox';
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { expose } from '../../shared/compat';
import { thAgo } from '../../lib/threads-panel-rules';
import { qDoneWords, tlHeld } from '../../lib/thread-rules';
import { attachmentsState } from '../attachments/state';
import { ownerLesson } from '../data';
import { esc, parseHead } from '../shell';
import { $ } from '../shell/page';
import { viewer } from '../shell/state';
import { tState, tlCard } from '../thread';
import { tlDot } from '../thread-parts/session-line';
import { threadState } from '../thread/state';
import { tPins } from '../threads-core';
import { NR_NONE } from '../viewer';
import { choicesOf, qplain } from '../words';
import { panelFilter, thDecide, thDraw, thGo, thHead, thRow, thSync } from './panel';
import { threadsPanelState } from './state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

/* qt-feed start */
// ---- the Inbox feed (kit-713, design question-threads.md "The feed"; owner decisions D1, D6, D10, E3) ----
// One list of rows under the filter, in #tl-list (#th-inbox, under the terminal's ask card): open questions in the
// kit's rank, the owner's lessons, then the threads it's the owner's move on (or with a proposal), then the rest; no
// group headers. Resolved: answered questions, kept lessons and resolved threads, newest first. A question, lesson or
// answered row opens its card alone (the cards stay in #questions and #answered, hidden until opened); a thread row
// opens the thread as thOpenRow does. FEED: the data inboxFill last drew (d: its questions less ANSWERED), the card
// open (its element id: q-, k- or a-<id>; a question's is the route's i, kit-715), its title, the th it was opened
// under, the feed's last HTML, and where Back returns (back: the filter, #th-body's scroll and the row's key).
export const FEED: Loose = { d: null, open: null, title: '', th: null, html: null, back: null, pressed: null, lost: null };
// The Inbox's card for a route's i (dashboard-shell@5): a lesson's (k-…) or an open question's, in #questions; null when
// it has none.
export const inboxCardOf = (i: Loose) => (typeof i === 'string' && i ? $('questions')?.querySelector(`:scope > [id="${CSS.escape(`${i.startsWith('k-') ? 'k' : 'q'}-${i}`)}"]`) ?? null : null);
export const feedAt = (x: Loose) => x.asked_at ?? x.created_at ?? '';
// a thread's open asks (thread ask), oldest first, as the thread view lists them; less those answered on this page (ANSWERED): the row moves on with the answer, as the bar does, not when the threads read lands (kit-1464)
export const feedAsks = (t: Loose) => (t.questions || []).filter((q: Loose) => q.status === 'open' && !attachmentsState.ANSWERED.has(q.id));
export function feedRows(f: Loose) {
  const d: Loose = FEED.d, o = d?.ooda;
  const threads = threadsPanelState.TL.threads || [], nums = feedNums();
  if (f === 'resolved') {
    const kept = (o?.knowledge || []).filter((k: Loose) => k.for_owner === true && k.status === 'accepted');
    const rows: Loose[] = [
      ...(o?.answered || []).map((q: Loose) => ({ key: `answered:${q.id}`, el: `a-${q.id}`, done: true, k: 'Question', at: q.answered_at, title: qplain(q.question, q.links), last: qDoneWords(q) })),
      ...kept.map((k: Loose) => ({ key: `kept:${k.id}`, href: `#lesson/${encodeURIComponent(k.id)}`, done: true, k: 'Lesson', at: (k.updates || []).filter((u: Loose) => u.status !== undefined).pop()?.at ?? k.created_at, title: k.plain || k.statement, last: 'Kept' })),
      ...threads.filter((t: Loose) => t.status === 'resolved').sort((a: Loose, b: Loose) => (b.resolved_at || '').localeCompare(a.resolved_at || '')).slice(0, 50).map((t: Loose) => ({ key: `thread:${t.id}`, at: t.resolved_at, html: thRow(t, nums, { line: t.outcome || 'Resolved' }) })).filter((r: Loose) => r.html !== NR_NONE),
    ];
    return rows.sort((a: Loose, b: Loose) => String(b.at ?? '').localeCompare(String(a.at ?? '')));
  }
  const open = new Set(threads.filter((t: Loose) => t.status === 'open').map((t: Loose) => t.id));
  const qs = d?.questions || [];
  // a question asked in an open thread shows there (D6); its thread resolved, it has a row of its own
  const shown = qs.filter((q: Loose) => !(q.thread && open.has(q.thread)));
  // a thread about an open question with a row is that question's chat, reached from the question (one asked in an
  // open thread has no row, so its chat keeps its own)
  const chats = new Set(shown.map((q: Loose) => `question:${q.id}`));
  const ts = threads.filter((t: Loose) => t.status === 'open' && !(t.subject?.kind === 'item' && chats.has(t.subject.ref)));
  const mine = (t: Loose) => feedAsks(t).length > 0 || tState(t) === 'ready' || tState(t) === 'you';
  const byAct = (a: Loose, b: Loose) => b.activity_at.localeCompare(a.activity_at);
  const tRows = [...ts.filter(mine).sort(byAct), ...ts.filter((t: Loose) => !mine(t)).sort(byAct)].map((t: Loose) => feedThread(t, nums)).filter((r: Loose) => r.html !== NR_NONE);
  const goals = new Map((o?.goals || []).map((g: Loose) => [g.id, g.title]));
  const qRows = shown.map((q: Loose) => {
    const door = q.kind === 'one-way-door' || q.class === 'one-way-door';
    const rec = choicesOf(q).find((c: Loose) => c.rec);
    // (round 21: their words sent with its chip in the planner's thread; round 22: still a question for them)
    const mark = `<span class="th-st q${door ? ' door' : ''}" role="img" aria-label="${door ? 'A one-way door' : 'A question'}"></span>`;
    return { key: `q:${q.id}`, el: `q-${q.id}`, mark, k: door ? 'Question · one-way' : 'Question', kcls: door ? ' k-door' : '', chip: goals.get(q.goal) ?? null, chipHref: !viewer() && goals.has(q.goal) ? `#goal/${encodeURIComponent(q.goal)}` : null, at: feedAt(q), title: qplain(q.question, q.links), last: pendingLast(q) ?? (rec ? `Recommended: ${rec.label}` : '') };
  });
  if (f === 'threads') return tRows;
  if (f === 'questions') return [...qRows, ...tRows.filter((r: Loose) => r.asking)];
  const lessons = (o?.knowledge || []).filter(ownerLesson).map((k: Loose) => ({ key: `lesson:${k.id}`, el: `k-${k.id}`, mark: '<i class="th-st lesson icon-lightbulb" role="img" aria-label="A lesson to keep"></i>', k: 'Lesson', kcls: ' k-lesson', at: k.created_at, title: k.plain || k.statement, last: '' }));
  return [...qRows, ...lessons, ...tRows];
}
// The pins' numbers by thread (thRow shows an open thread's beside where its subject is).
export const feedNums = () => new Map(tPins(threadsPanelState.TL.threads).flatMap((g: Loose) => g.ids.map((id: Loose) => [id, g.n])));
// An open thread's row: thRow's (its mark, where its subject is, a note to check), its mark the owner's move with an
// open ask, and one line: the supervisor replying, else the ask (blue), else the supervisor's last words.
export function feedThread(t: Loose, nums: Loose) {
  const asks = feedAsks(t), all = t.questions || [];
  const st = asks.length && tState(t) !== 'ready' ? 'you' : tState(t);
  const sup: Loose = [...(t.turns || [])].reverse().find((u: Loose) => u.by !== 'owner');
  // replying while the typing dot shows: a stopped reply's words or an unfinished mark aren't (kit-718)
  const typing = tlDot(t);
  const last = typing ? 'Supervisor is replying…' : asks.length ? `Asks you (${all.indexOf(asks[0]) + 1} of ${all.length}): ${asks[0].question}` : sup ? `Supervisor: ${String(sup.text).replace(/\s+/g, ' ').trim()}` : '';
  return { key: `thread:${t.id}`, at: t.activity_at, asking: asks.length > 0, html: thRow(t, nums, { st, line: last, ask: !typing && asks.length > 0 }) };
}
export function feedRowHtml(r: Loose) {
  if (r.html) return r.html;
  // a mark says whose move it is: a resolved row has none (as the thread list's resolved rows had none)
  const mark = r.mark ?? '';
  const inner = `${mark}<span class="th-s"><span class="k${r.kcls ?? ''}">${esc(r.k)}</span>${r.chip ? `<span class="sj-chip"${r.chipHref ? ` data-sj-peek="${esc(r.chipHref)}"` : ''}>${esc(r.chip)}</span>` : ''}</span><span class="th-tm">${esc(thAgo(r.at))}</span><span class="th-w">${esc(r.title)}</span>${r.last ? `<span class="th-last${r.ask ? ' ask' : ''}">${esc(r.last)}</span>` : ''}`;
  const cls = `th-row${r.st ? ` st-${r.st}` : ''}${r.done ? ' done' : ''}`;
  if (r.href) return `<li><a class="${cls}" href="${esc(r.href)}" data-feed="${esc(r.key)}">${inner}</a></li>`;
  return `<li><button type="button" class="${cls}" data-feed="${esc(r.key)}" data-feed-el="${esc(r.el)}">${inner}</button></li>`;
}
// The card open as the route has it (thDraw's, before its pane, which shows Back while one is open; and the feed's): a
// card opened under another th (a filter pressed, Back in history) closed; a question's view is the route's i (kit-715):
// the card i names open, and no other question's; an i with no card here (answered elsewhere since: this read dropped
// it) decided again, its peek in its place (thDecide).
export function feedSync() {
  if (viewer()) return;
  if (FEED.open && FEED.th !== threadState.TH.th) FEED.open = null;
  const iq = threadState.TH.i ? `q-${threadState.TH.i}` : null;
  if (iq && inboxCardOf(threadState.TH.i)?.id === iq) { if (FEED.open !== iq) { FEED.open = iq; FEED.th = threadState.TH.th; FEED.title = feedQTitle(iq); } }
  else if (FEED.open?.startsWith('q-') && FEED.open !== iq) FEED.open = null;
  if (threadState.TH.i && !inboxCardOf(threadState.TH.i)) { thDecide(); const i = (parseHead(thHead(), SHELL_ROUTES) as Loose).state?.i; threadState.TH.i = typeof i === 'string' ? i : null; }
}
// The feed under the filter in force, written only when its HTML changed and nothing in it is pressed or focused
// (tlHeld); then the cards: every one hidden but the one open.
// view: a draw for a route (thDraw's), which writes the rows even while one holds the focus, as the pane is written;
// thFocus then puts the focus on the row drawn in its place
export function feedDraw(view: Loose = false) {
  const ul: Loose = $('tl-list');
  if (!ul || viewer()) return;
  const was = FEED.open;
  feedSync();
  // an open card no longer drawn (answered, kept, from here or elsewhere): the feed again. A question answered here
  // leaves while its answer posts (ANSWERED): refused, its card is drawn again and opens again, the refusal on it, if
  // nothing else was opened and the filter is the same (lost)
  if (FEED.open && !document.getElementById(FEED.open)) {
    FEED.lost = FEED.open.startsWith('q-') && attachmentsState.ANSWERED.has(FEED.open.slice(2)) ? { el: FEED.open, th: FEED.th, title: FEED.title } : null;
    FEED.open = null;
  }
  if (FEED.lost && (FEED.open || FEED.lost.th !== threadState.TH.th)) FEED.lost = null;
  else if (FEED.lost && document.getElementById(FEED.lost.el)) {
    if (attachmentsState.REFUSED.has(FEED.lost.el.slice(2))) ({ el: FEED.open, th: FEED.th, title: FEED.title } = FEED.lost);
    FEED.lost = null;
  }
  const rows = feedRows(panelFilter(threadState.TH.th) ?? 'inbox');
  const html = rows.map(feedRowHtml).join('');
  if (html !== FEED.html && (view || !(tlHeld(ul) || (FEED.pressed && ul.contains(FEED.pressed))))) { FEED.html = html; ul.innerHTML = html; }
  ul.hidden = !!FEED.open || !rows.length;
  const none = $('qt-none');
  if (none) none.hidden = !!FEED.open || rows.length > 0;
  // a card hidden with its ⋯ menu open (left open as it closed: Back, another card, another filter) shuts it, so the
  // card opens again with its menu shut and a first press on ⋯ opens it (kit-1437); a thread's card in it keeps its own
  for (const box of [$('questions'), $('answered')]) for (const c of (box?.children || []) as Loose) {
    c.hidden = c.id !== FEED.open;
    if (c.hidden) for (const m of c.querySelectorAll('details.menu[open]')) if (!m.closest('#tl-card')) m.open = false;
  }
  // the open question's view (kit-715): its answer pinned at the panel's foot (qt-question-css); no other card
  for (const c of ($('questions')?.children || []) as Loose) c.classList.toggle('qv-open', c.id === FEED.open && c.id.startsWith('q-'));
  // its own thread mounted in it again (tlCard): a rebuild of #questions (inboxFill, just before) took the card with it
  tlCard();
  // a view the route's i opened or closed on a data read (not thDraw's own): the pane follows (Back, or the filter)
  if (!view && FEED.open !== was && (was?.startsWith('q-') || FEED.open?.startsWith('q-'))) thDraw();
}
// An open question's own card title, as its row has it.
export const feedQTitle = (el: Loose) => { const q = (FEED.d?.questions || []).find((x: Loose) => `q-${x.id}` === el); return q ? qplain(q.question, q.links) : ''; };
// A question, lesson or answered card opened from its row (or a road, inboxAt): the feed gives way to it, Back in the
// pane; where Back returns is kept (row: its key, for the focus). A question's card is its view, in the address
// (kit-715, dashboard-shell@5): i=<q-id>, a new entry from a row, the entry changed in place by a road. Its own
// thread no longer opens it (kit-713's feedFollow): that thread is the view's chat.
export function feedOpen(el: Loose, { row = null, title = null }: Loose = {}) {
  const card = document.getElementById(el);
  if (!card) return;
  const body = $('th-body');
  // (a road, with no row: no place to return to, and none left from an earlier row)
  FEED.back = row ? { filter: threadState.TH.th, scroll: body?.scrollTop ?? 0, key: row } : null;
  FEED.open = el;
  FEED.th = threadState.TH.th;
  FEED.title = title || card.querySelector('h4, h3')?.textContent!.trim() || card.querySelector('a, b')?.textContent!.trim() || '';
  // (set after thGo, whose route may run first: the head it wrote is in force at once)
  if (el.startsWith('q-') && card.parentElement?.id === 'questions') { thGo({ th: threadState.TH.th || 'inbox', i: el.slice(2), replace: !row }); threadState.TH.i = el.slice(2); }
  thDraw({ view: true });
  if (body) body.scrollTop = 0;
  ($('th-pane')!.querySelector('[data-tl-back]') as Loose)?.focus({ preventScroll: true });
}
// Back to the feed: the filter it was opened on, #th-body's scroll then, the focus on its row (once the feed shows).
export function feedBack() {
  const b: Loose = FEED.back, body = $('th-body'), ul = $('tl-list');
  if (!b || b.filter !== threadState.TH.th || !ul || ul.hidden || !body || $('th-inbox')?.hidden) return false;
  FEED.back = null;
  (ul.querySelector(`[data-feed="${CSS.escape(b.key)}"]`) as Loose)?.focus({ preventScroll: true });
  body.scrollTop = b.scroll;
  return true;
}
// The row Back shows in the pane while a card is open: as an open thread's (thListHtml), its title.
export const feedBackHtml = () => `<div class="th-back"><button type="button" class="ghost icon-btn" data-tl-back aria-label="Back to the Inbox" title="Back to the Inbox"><i class="icon-arrow-left" aria-hidden="true"></i></button><span class="th-bt">${esc(FEED.title)}</span></div>`;
// The region's listeners (index.html adds them at load; here bootThreadsPanel() runs this where index.html's qt-feed
// region sits, after the qt-tabs statements).
export function bootFeed() {
  // A row pressed holds the feed's redraw until the click it makes (a threads read between the press and the release
  // would replace the row under it, and the click land on nothing): the layer's own press hold (TL.pressed) leaves
  // #th-inbox to the page's, which holds render() but not the threads read's draw.
  {
    let press = 0; // which press: a release timer run late, after the next press began, ends only its own press's hold
    window.addEventListener('pointerdown', (e: Loose) => { press++; FEED.pressed = e.target?.closest?.('#tl-list') ? e.target : null; }, true);
    for (const up of ['pointerup', 'pointercancel']) window.addEventListener(up, () => { const mine = press; setTimeout(() => { if (!FEED.pressed || press !== mine) return; FEED.pressed = null; if ($('th-inbox') && !$('th-inbox')!.hidden) feedDraw(); }, 0); }, true);
  }
  // a question, lesson or answered row: its card (a thread's row is data-tl-open's, threads-layer)
  document.addEventListener('click', (e: Loose) => {
    const b: Loose = e.target.closest?.('#tl-list [data-feed-el]');
    if (!b || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    thSync();
    feedOpen(b.dataset.feedEl, { row: b.dataset.feed, title: b.querySelector('.th-w')?.textContent });
  });
}
/* qt-feed end */
// kit-1469: kit-939's tests call feedRows as index.html's top-level function
expose('feedRows', feedRows);
