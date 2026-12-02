// kit-1128: a question's view (kit-715, 36c3fc12): index.html's qt-question region, its view part (qvRef, qvOf,
// qvThread, qvSlot, qvAskWords, qvChatting, qvBack and the region's four listeners, index.html:12975-13040 at
// 36c3fc12), exported. The region's words part (qDoor, qBadge, qRiskAge, qAnswer) is lib/words-plain.ts's, between the
// same markers. Words reaches qvAskWords through its wire (an arrow that looks it up at call time), tlSend reaches qvRef
// through wireThreadSend; the listeners go in bootQuestion(), which bootThreadsPanel() runs right after bootFeed()
// (APPS.md, apps-src@2). feed.ts, panel.ts and this module import each other: each reads the others only inside its
// functions. index.html's TL, TH, VIEWER and DATA are threadsPanelState.TL, threadState.TH, viewer() and shell.DATA.
import { tlEl } from '../../lib/threads-panel-rules';
import { shell, viewer } from '../shell/state';
import { tlDraw } from '../thread';
import { threadState } from '../thread/state';
import { tLine } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { qplain } from '../words';
import { FEED, inboxCardOf } from './feed';
import { thGo } from './panel';
import { threadsPanelState } from './state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

/* qt-question start */
// The chat inside the view (kit-715; design question-threads.md, "A question's view"): a question's own thread is drawn
// by the thread card (threads-layer's tlCard, its send, pending turns, files and typing dot) in the view's .qv-chat-slot,
// under the context. On the answer side (i, no t) its turns show and the answer bar is the pinned bar; on the chat side
// (i and t, or a draft from Ask) the card's composer is, with Back at its top left.
// The open question a subject is about: question:<qid>, qid an open question with its card in the Inbox and its own feed
// row (one asked in an open thread has none: that thread is its chat); else null. Never in the /view/ tab.
export function qvRef(s: Loose) {
  if (viewer() || s?.kind !== 'item' || !String(s.ref ?? '').startsWith('question:')) return null;
  const qid = String(s.ref).slice(9);
  const q = ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === qid);
  if (!q || !inboxCardOf(qid) || (q.thread && threadsPanelState.TL.threads.some((x: Loose) => x.id === q.thread && x.status === 'open'))) return null;
  return qid;
}
// A question thread's question (its subject's), else null
export function qvOf(t: Loose) { return qvRef(t?.subject); }
// A question's own thread: the one whose subject is question:<qid>, the open one first (kit-97 keeps one per subject),
// else the newest resolved; null when it has none
export function qvThread(qid: Loose) {
  const all = (threadsPanelState.TL.threads || []).filter((t: Loose) => t.subject?.kind === 'item' && t.subject.ref === `question:${qid}`);
  return all.find((t: Loose) => t.status === 'open') ?? all.filter((t: Loose) => t.status === 'resolved').sort((a: Loose, b: Loose) => (b.resolved_at || '').localeCompare(a.resolved_at || ''))[0] ?? null;
}
// The open view's slot for its thread (the route's i, its card open in the feed), else null
export function qvSlot() {
  const c = threadState.TH.i && FEED.open === `q-${threadState.TH.i}` ? inboxCardOf(threadState.TH.i) : null;
  return c?.id === `q-${threadState.TH.i}` ? c.querySelector(':scope > .qv-chat-slot') : null;
}
// Ask about this's words: with the thread's own turns counted (a proposal, drawn as a turn, is not one)
export function qvAskWords(qid: Loose) {
  const n = qvThread(qid)?.turns?.length ?? 0;
  return n ? `Ask about this · ${n}` : 'Ask about this';
}
// The open view shows its chat: its thread open, or a draft from its Ask
export function qvChatting() { return !!threadState.TH.i && ((!!threadsPanelState.TL.open && qvOf(threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open)) === threadState.TH.i) || (!threadsPanelState.TL.open && !!threadsPanelState.TL.draft && qvRef(threadsPanelState.TL.draft.subject) === threadState.TH.i)); }
// Back from the chat side, to the answer: the thread's t dropped, a new entry, the view's i kept (so the pick, the
// note's words and files stay as page memory has them); a draft, or a thread started from it the address doesn't have
// yet, let go in place (no entry was made for it)
export function qvBack() {
  if (!threadState.TH.t || threadsPanelState.TL.open !== threadState.TH.t) {
    threadsPanelState.TL.draft = null;
    threadsPanelState.TL.open = null;
    threadsPanelState.TL.resolving = false;
    threadState.TH.adopt = null;
    return void tlDraw();
  }
  thGo({ th: threadState.TH.th || 'inbox', t: null });
}
// The region's listeners (index.html adds them at load; here bootThreadsPanel() runs this where index.html's
// qt-question region sits, after the qt-feed and qt-bar regions).
export function bootQuestion() {
  // Ask about this: with a thread, its chat (t beside i, a new entry); with none, a draft in the view's slot, its box
  // focused, no entry until the first send (tlSend adopts it into the address beside i)
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('[data-qv-ask]');
    if (!b) return;
    const qid = b.dataset.qvAsk, t = qvThread(qid);
    if (t) return void thGo({ th: threadState.TH.th || 'inbox', i: qid, t: t.id });
    const q = ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === qid);
    if (!q) return;
    threadsPanelState.TL.open = null;
    threadsPanelState.TL.resolving = false;
    threadsPanelState.TL.draft = { subject: { kind: 'item', ref: `question:${qid}` }, title: tLine(qplain(q.question, q.links), threadsCoreState.T_TITLE_MAX), ask: qid };
    tlDraw();
    tlEl('tl-c-text')?.focus();
  });
  document.addEventListener('click', (e: Loose) => { if (e.target.closest?.('[data-qv-back]')) qvBack(); });
  // The composer had the focus: a redraw that rebuilds #questions under it (redrawNow) puts it back (tlCard). A blur the
  // owner made clears it, once the task that made it is over (a rebuild's own blur leaves the box focused again by then).
  document.addEventListener('focusin', (e: Loose) => { (threadsPanelState.TL as Loose).cardFocus = e.target?.id === 'tl-c-text'; }, true);
  document.addEventListener('focusout', (e: Loose) => { const el = e.target; if (el?.id === 'tl-c-text') setTimeout(() => { if (document.activeElement !== el) (threadsPanelState.TL as Loose).cardFocus = false; }, 0); }, true);
}
/* qt-question end */
