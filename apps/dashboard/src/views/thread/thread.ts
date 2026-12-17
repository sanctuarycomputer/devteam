// kit-1005: one thread (index.html's thread lines): a question's card, the turns and cards, tlCardBody, the card's
// place, its draft, tlCard and tlDraw, the pane question (ask), the inbox pins, adopt, the acts, and the viewer's
// text selection and stage (tsFrame … avFrameLoad).
// kit-1128: kit-715's lines (36c3fc12, index.html:11074-11336): a question's own thread mounted in its view
// (tlCardBody's qv, tlPlaceCard's parking, tlCard's slot and the card kept by reference, TL.cardEl), and kit-1125's
// askDraw() after the frame is rebuilt (b3db855b).
// kit-1466: kit-74's via label (60117367, index.html:13676-13679): tlTurns' viaLabel and name.
// kit-1469: kit-939's note rounds (5c67dd9b, index.html:14064-14071): tlCardBody's "Note n of N" (#tl-c-nr).
import { ASK_DRAWN, TL_SEEN, askArmed, askEscCancels, askShown, tlDraftKey, tlHeld, tlOpenWarn, tlPinsInto, qNowAnswer, tsMint, cutOutcome } from '../../lib/thread-rules';
import { chipsHtml, compoundBox, drawPills, filesWords, isFilled, moveAttach, putAttach, sendable, takeAttach } from '../attachments';
import { MAC } from '../attachments/compound-box';
import { attachmentsState } from '../attachments/state';
import { press } from '../data';
import { thAgo } from '../../lib/threads-panel-rules';
import { lsDel, lsGet, lsSet } from '../review';
import { drawSettings } from '../settings';
import { settingsState } from '../settings/state';
import { esc } from '../shell';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { tBytes, tCardState, tFrameTitle, tKey, tLine, tPendingTurn, tPins, tPlace, tRoom } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { dataAnswered, inInbox, presHere, qvAskWords, qvOf, qvRef, qvSlot, qvThread, tArtFpNow, tHad, thDraw, thGo, thWidth, tlCardFrame, tlCtx, tlEl, tlHide, tlHome, tlInPanel, tlInboxHome, tlMark, tlRef, tlRefresh, tlRelay, tlRowOf, tlSettingOf, tlStart, tlSuggOf, tlTargetRect, tlVisible, tsPins, tsWatch } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { avNotes, avShowMe, avStep, nrKey, nrOf, tNoteState, tShot, tsBar, tsForget } from '../viewer';
import { tShown } from '../viewer/notes';
import { viewerState } from '../viewer/state';
import { linkify, oaSig, qblock, qinline, questionCard, ticketMap, when, who } from '../words';
import { wordsState } from '../words/state';
import { threadState } from './state';
import { TL_OUT_MAX, tlBarBtn, tlBarWatch, tlOutBytes, tlProposal, tlTyping } from './bar';
import { copyLinkButton } from '../../lib/copy-link';
import { presence } from '../../shared/presence';
import { tlAnswersHtml, tlChipDraw } from '../thread-parts/answer-chip';
import { MARK, headU, tlMarkU } from '../thread-parts/links';
import { liveFlashSoon, liveIs, liveSettle } from '../thread-parts/live';
import { qaBar, qaHead, qaOf, qaTurn } from '../thread-parts/question-turns';
import { tlSessionDraw } from '../thread-parts/session-line';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// tlAct's toast is window.toast, looked up at each call as index.html's one script calls its global (kit-1103's rule), so a
// test's wrap of window.toast sees the call
const toast = (...a: Loose[]) => (window as Loose).toast(...a);

export function tlQuestion(q: Loose, reasonText: Loose) {
  if (attachmentsState.ANSWERED.has(q.id)) return `<div class="card small tl-q done"><div class="answered-note"><i class="icon-circle-check" aria-hidden="true"></i> Answered: <b>${esc(attachmentsState.ANSWERED.get(q.id))}</b></div></div>`;
  const open = ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === q.id);
  if (q.status === 'open' && open && open.kind !== 'review' && !(open.secrets || []).length) return questionCard(open, (shell.DATA as Loose).ooda, reasonText, true);
  const said = q.status === 'open' && !open ? dataAnswered(q.id) : null;
  if (said) return tlDone(q, said);
  if (q.status === 'open') return `<div class="card small tl-q"><b>${qinline(q.question, q.links)}</b><div class="meta"><a class="linkish" href="#q/${encodeURIComponent(q.id)}">Answer it in the Inbox</a></div></div>`;
  // a detail question's answer now is the page's to say (round 15, AD3)
  return tlDone(q, q.detail ? dataAnswered(q.id) ?? q : q);
}
// A question that isn't open, with its answer and where from as a (the thread's copy, or the page's data) has them.
export const tlDone = (q: Loose, a: Loose) => `<div class="card small tl-q"><div>${qinline(q.question, q.links)}</div>${qNowAnswer(a) ? `<div><b>${esc(qNowAnswer(a))}</b></div>` : ''}<div class="meta">${esc(a.detail_closed ? (a.detail_closed.from === 'parked' ? (a.detail_closed.let_go ? 'set aside: its goal was let go' : 'set aside while its goal is parked') : `closed unanswered: went with ${a.detail_closed.went_with}`) : a.status === 'answered' ? `answered ${(wordsState.CHANNEL_WORDS as Loose)[a.channel] || ''}` : a.status)}</div></div>`;
// A turn's words, or the question it asks.
export function tlTurnBody(u: Loose, t: Loose) {
  const q = u.question ? t.questions.find((x: Loose) => x.id === u.question) : null;
  return q ? tlQuestion(q, Object.fromEntries(((shell.DATA as Loose)?.ooda?.reasons || []).map((r: Loose) => [r.id, r.means]))) : u.by === 'owner' ? `<div class="tl-text">${linkify(u.text)}</div>` : `<div class="tl-text ctx">${qblock(u.text)}</div>`;
}
// Each turn's files as chips under its words; files sent alone (kit-171 §4) show their chips, not the words the
// kit recorded for them, pending or posted.
export function tlTurns(t: Loose, fold: Loose = false) {
  // an owner turn a person on the box gave names them (kit-252); older lines, a laptop and a pending turn say You
  // a ticket's or planner's turn names its session (kit-109): who()'s words, capitalised
  const label = (w: Loose) => { const n = who(w); return esc(`${n.charAt(0).toUpperCase()}${n.slice(1)}`); };
  // a turn a computer posted names it too (kit-74): "<name> via <computer>", the label flattened as the
  // pane line has it (a control, format or separator character a space) and escaped
  const viaLabel = (s: Loose) => String(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim() || 'a computer';
  const name = (u: Loose) => (u.by === 'owner' ? `${u.person ? esc(u.person.name) : 'You'}${typeof u.via_label === 'string' ? ` via ${esc(viaLabel(u.via_label))}` : ''}` : typeof u.writer === 'string' && (ticketMap().has(u.writer) || /^plan-[a-z0-9]/.test(u.writer)) ? label(u.writer) : 'Supervisor');
  // a turn's Copy link (kit-271), for a turn with an id in a thread that has one (not a pending send's)
  const link = (u: Loose) => (u.id && !String(t.id ?? '').startsWith('pending-') ? ` ${copyLinkButton('turn', { data: { u: u.id } })}` : '');
  // who and when under each bubble (kit-714, D8): the age, kept current by tlCardBody, the time in its title; then,
  // while a session responds, the typing dot (qt-stream)
  // with fold (any thread but a question's own, kit-716): a turn that asks is qt-asks' to draw, when it says so
  let arrived = false;
  const drawn: Loose[] = t.turns.map((u: Loose) => {
    const own = fold && u.question ? qaTurn(t, u) : null;
    if (own !== null && typeof own === 'string') return { at: u.at, html: own };
    // an answered question's folded card is its turn, addressed by its u like any other (kit-270, final-1 F2)
    if (own !== null) return u.id ? { ...own, html: own.html.replace(/^<div class="tl-turn[^"]*"/, (m: Loose) => `${m} data-u="${esc(u.id)}"`).replace(/<\/div>$/, () => `${link(u)}</div>`) } : own;
    // someone else's turn that came on presence's changed (presenceLive): the arrival class and "just now"
    const arr = !!u.id && liveIs(`u:${u.id}`);
    arrived ||= arr;
    return { at: u.at, html: `<div class="tl-turn ${u.by}${arr ? ' tl-arrived' : ''}"${u.id ? ` data-u="${esc(u.id)}"` : ''}>${tlTurnBody(isFilled(u.text, u.files) ? { ...u, text: '' } : u, t)}${chipsHtml(u.files ?? [])}${u.refs.length ? `<div class="tl-refs">${u.refs.map(tlRef).join('')}</div>` : ''}${tlAnswersHtml(u)}<div class="meta">${name(u)} · ${u.unseen ? `<span title="${esc(`${when(u.said_at)}, as its line gives: the supervisor's kit hasn't read it yet, so it shows last`)}">${esc(thAgo(u.said_at) || 'just now')}, unseen</span>` : arr ? `<span data-live-age="${esc(u.at)}" title="${esc(when(u.at))}">just now</span>` : `<span data-age="${esc(u.at)}" title="${esc(when(u.at))}">${esc(thAgo(u.at) || 'now')}</span>`}${link(u)}</div></div>` };
  });
  // planner-asks-1 (review 14): a planner's turns past the ones a thread shows unread wait for the supervisor's kit
  if (t.planner_held) drawn.push({ at: '9999', html: `<div class="meta">${esc(`${t.planner_held} more from the planner, shown once the supervisor's kit reads ${t.planner_held === 1 ? 'it' : 'them'}`)}</div>` });
  // a card sits at its answer's time among the turns; an array sort is stable, so equal times keep their order
  if (fold) drawn.sort((a: Loose, b: Loose) => Date.parse(a.at) - Date.parse(b.at));
  if (arrived) liveFlashSoon();
  return drawn.map((d: Loose) => d.html).join('') + tlTyping(t);
}
// The card's body, redrawn only when what it shows changed and never under the owner's hands (a
// focused control in its turns, a question card mid-answer), so a pick or a note survives a poll.
export function tlCardBody(t: Loose) {
  const s = t ? t.subject : threadsPanelState.TL.draft.subject;
  const title = t ? t.title : threadsPanelState.TL.draft.title || 'A new thread';
  tlEl('tl-c-title')!.textContent = title;
  // an artifact note's place in its round, "Note 3 of 7", a link to the round's card (kit-939)
  const nrb = tlEl('tl-c-nr') as Loose, nr = t && nrKey(t) ? nrOf(t) : null;
  if (nrb) {
    const w = nr ? `Note ${nr.pin.get(t.id)} of ${nr.notes.length}` : '';
    if (nrb.textContent !== w) nrb.textContent = w;
    if (nrb.hidden !== !nr) nrb.hidden = !nr;
    if (nr && nrb.dataset.nrRound !== nr.key) nrb.dataset.nrRound = nr.key;
  }
  // a question's own thread, or a draft about it, mounted in its view (kit-715, tlCard): the chat inside the view
  // (.qv-chat), Back for its acts, never the resolve side, a proposal drawn as a supervisor turn
  const qv = !!tlEl('tl-card')!.parentElement?.classList.contains('qv-chat-slot');
  tlEl('tl-card')!.classList.toggle('qv-chat', qv);
  // Resolve or Reopen, drawn only when it changes: a press held across a poll still lands its click
  const acts = qv ? '<button type="button" class="ghost" data-qv-back><i class="icon-arrow-left" aria-hidden="true"></i>Back</button>' : t ? (t.status === 'resolved' ? '<button type="button" class="ghost" data-tl-reopen>Reopen</button>' : '<button type="button" class="ghost" data-tl-resolve>Resolve</button>') : '';
  if (acts !== threadsPanelState.TL.acts) { threadsPanelState.TL.acts = acts; tlEl('tl-c-acts')!.innerHTML = acts; }
  // the bar's side (kit-714, D11), chosen as the card opens on a thread (a new frame): the resolve side while the
  // supervisor proposes an outcome, else the reply box. A proposal coming or going while it is open moves nothing
  // (the reply side's head says one stands); Back and Resolve move it; a thread no longer open has none.
  const live = !!t && t.status === 'open' && !!tlProposal(t);
  const bar = tlEl('tl-c-bar')!;
  // the question the bar asks (kit-716, qt-asks): a card opening on a thread opens on it, over a live proposal
  const qa = !qv && t?.status === 'open' ? qaOf(t) : null;
  if (t && (threadsPanelState.TL as Loose).barEl !== bar) { (threadsPanelState.TL as Loose).barEl = bar; (threadsPanelState.TL as Loose).barSide = live && !qv ? 'resolve' : 'reply'; (threadsPanelState.TL as Loose).askChat = null; (threadsPanelState.TL as Loose).asked = qa?.id ?? null; (threadsPanelState.TL as Loose).wasAsking = false; }
  // the resolve side ends with the thread: reopened in the same card, it shows the reply box (final-1 F1)
  if (t && (t.status !== 'open' || qv)) (threadsPanelState.TL as Loose).barSide = 'reply';
  // and so does Resolve's press: a thread resolved, then reopened, only from a poll shows the reply box (kit-1112)
  if (t && t.status !== 'open') threadsPanelState.TL.resolving = false;
  // a question arriving takes the bar, unless the owner is busy there (the resolve side, or typing in its boxes): the
  // bar then stays, with Back to it (Call 2)
  if (qa && (threadsPanelState.TL as Loose).asked !== qa.id && (threadsPanelState.TL as Loose).askChat !== t.id && ((threadsPanelState.TL as Loose).resolving || (threadsPanelState.TL as Loose).barSide === 'resolve' || ['tl-c-text', 'tl-outcome'].includes(document.activeElement?.id as Loose))) (threadsPanelState.TL as Loose).askChat = t.id;
  (threadsPanelState.TL as Loose).asked = qa?.id ?? null;
  if (!qa && t && (threadsPanelState.TL as Loose).askChat === t.id) (threadsPanelState.TL as Loose).askChat = null;
  const asking = !!qa && (threadsPanelState.TL as Loose).askChat !== t.id;
  // the last one answered: a live proposal's resolve side (as the artifact draws it), else the reply box (Call 7)
  if ((threadsPanelState.TL as Loose).wasAsking && !qa) (threadsPanelState.TL as Loose).barSide = live ? 'resolve' : 'reply';
  (threadsPanelState.TL as Loose).wasAsking = asking;
  const res = !asking && !qv && !!t && t.status === 'open' && (threadsPanelState.TL.resolving || (threadsPanelState.TL as Loose).barSide === 'resolve');
  // the slot the question is drawn in, at the top of the bar, redrawn only when what it shows changes and never under
  // the owner's hands; emptied (its key with it) while the bar shows anything else. Back, beside the state line,
  // while the thread has a question and the bar is elsewhere
  if (!tlEl('tl-c-qa')) bar.insertAdjacentHTML('afterbegin', '<div id="tl-c-qa"></div>');
  const slot = tlEl('tl-c-qa') as Loose;
  const qd = asking ? ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === qa.id) : null;
  const qk = asking ? JSON.stringify([t.id, qa.id, qaHead(t, qa), attachmentsState.REFUSED.get(qa.id)?.n ?? null, qd?.hash ?? null, qd?.links_moved ?? null, oaSig(qd)]) : '';
  if (slot.said !== qk && (!qk || !slot.contains(document.activeElement))) { slot.said = qk; slot.innerHTML = qk ? qaBar(t, qa) : ''; }
  bar.classList.toggle('asks', asking);
  if (!tlEl('tl-c-qaback')) bar.querySelector(':scope > .tl-bar-h')?.insertAdjacentHTML('afterbegin', '<button type="button" class="ghost" id="tl-c-qaback" data-qa-back hidden><i class="icon-arrow-left" aria-hidden="true"></i>Back</button>');
  const back = tlEl('tl-c-qaback');
  if (back && back.hidden !== !(qa && !asking)) back.hidden = !(qa && !asking);
  // the resolve side, redrawn only when it changes, so a half-typed outcome stays
  const rk = !res ? '' : `form:${t.id}:${live ? tlProposal(t).at : ''}:${t.questions.filter((q: Loose) => q.status === 'open').length}`;
  if (rk !== threadsPanelState.TL.readyKey) {
    // a question answered meanwhile changes the warning, never the words being typed or the caret
    const was = tlEl('tl-outcome'), kept = (was as Loose)?.value ?? '', focused = document.activeElement === was, caret = (was as Loose)?.selectionStart ?? 0;
    threadsPanelState.TL.readyKey = rk;
    tlEl('tl-c-ready')!.innerHTML = !rk ? '' : tlResolveForm(t);
    const now = tlEl('tl-outcome');
    if (now && kept) { (now as Loose).value = kept; if (focused) { now.focus(); (now as Loose).setSelectionRange(caret, caret); } }
    tlBarWatch(tlEl('tl-c-ready'));
  }
  bar.classList.toggle('res', !!rk);
  // on the reply side, a proposal standing is said in its head, beside Resolve (the artifact's "an outcome is proposed")
  const prop = tlEl('tl-c-prop')!;
  if (prop.hidden !== (!live || qv)) prop.hidden = !live || qv;
  tlBarBtn();
  // a note on an artifact (kit-145): what there is to check (a session's mark or the supervisor's proposal, as
  // text), a mark withdrawn, and where the step that opened it landed; redrawn only when it changes. Resolve
  // sends the mark's time as drawn (TL.drawnAt); a pointer's press counts once it has sat still for a second
  // (avStep.press): one that swaps in under the pointer isn't accepted by a click meant for the last one.
  let box0 = document.getElementById('tl-c-note');
  if (!box0) {
    box0 = document.createElement('div');
    box0.id = 'tl-c-note';
    box0.innerHTML = '<div></div><div></div>';
    tlEl('tl-c-ask')!.before(box0);
  }
  const check = s?.kind === 'artifact' && !!t && tNoteState(t) === 'check' && !threadsPanelState.TL.resolving && (t.check === 'addressed' ? t.addressed : t.check === 'ready' ? t.ready : null);
  const off = (avStep as Loose).off && (avStep as Loose).off.id === t?.id && (avStep as Loose).off.av === viewerState.AV ? (avStep as Loose).off : null;
  const sha = check && t.check === 'addressed' && /^[0-9a-f]{7,64}$/.test(check.sha ?? '') ? ` · ${check.sha.slice(0, 7)}` : '';
  // each part redrawn on its own, so where a step landed (the page's word) never takes a press from Resolve
  const draw = (el: Loose, html: Loose) => { if (el && el.said !== html) { el.said = html; el.innerHTML = html; } };
  const above = [
    off?.gone && viewerState.AV?.at === 'main' && '<div class="tl-nview">Showing main: the version with the change is gone.</div>',
    t && (avStep as Loose).unseen(t) && '<div class="tl-nview">Not on this view</div>',
    t?.unready && s?.kind === 'artifact' && t.status === 'open' && `<div class="tl-wd"><div class="tx">The supervisor withdrew a mark: ${esc(t.unready.reason)}</div></div>`,
  ].filter(Boolean).join('');
  draw(box0.children[0], check ? '' : above);
  // (named by note and mark: another's block is always a new one, never this one under the pointer)
  draw(box0.children[1], !check ? '' : `<div class="tl-addr" data-for="${esc(`${t.id} ${check.at}`)}"><div class="tl-words"><div class="tl-said"></div><div class="by">${t.check === 'addressed' ? `Addressed by ${esc(check.by)}${sha}` : 'Proposed by the supervisor'}</div><div class="tx">${esc(t.check === 'addressed' ? check.note : check.outcome)}</div>${tlOpenWarn(t, (q: Loose) => !!dataAnswered(q.id))}<div class="tl-pic"></div></div><div class="row-inline">${(avShowMe as Loose).to(t) ? `<button type="button" class="ghost" data-tl-show="${esc(t.id)}">Show me</button>` : ''}<button type="button" data-tl-accept class="waiting" title="Read it first">Resolve</button></div></div>`);
  if (check) {
    draw(box0.querySelector('.tl-said'), above);
    draw(box0.querySelector('.tl-pic'), tShot(t));
    ((threadsPanelState.TL as Loose).drawnAt ??= {})[t.id] = check.at;
    (avStep as Loose).watch();
  }
  // seen only when the owner can see it: a reply landing in a hidden tab still gets its dot
  if (t && document.visibilityState === 'visible') tlSeen(t);
  const turns = tlEl('tl-c-turns');
  const sig = JSON.stringify([t, s, title, qv, qa?.id ?? null, !!t && tlTyping(t), (t?.questions || []).map((q: Loose) => [q.id, ((shell.DATA as Loose)?.questions || []).some((x: Loose) => x.id === q.id), !!dataAnswered(q.id), attachmentsState.ANSWERED.has(q.id), attachmentsState.REFUSED.get(q.id)?.n ?? null, ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === q.id)?.links_moved ?? null, oaSig(((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === q.id))])]);
  if (sig !== threadsPanelState.TL.sig && !turns!.contains(document.activeElement)) {
    threadsPanelState.TL.sig = sig;
    const now = t ? tlHome(s) ?? tlSuggOf(s)?.el ?? null : null;
    // the names as the dock shows them, so a title the log cut at 120 isn't "changed"
    const note = !t ? '' : (s?.kind === 'item' && !now) || tlRowOf(s)?.el === null ? 'not on the page now' : now && tLine((now as Loose).dataset.title, threadsCoreState.T_TITLE_MAX) !== tLine(t.title, threadsCoreState.T_TITLE_MAX) ? 'changed since' : s?.kind === 'artifact' && s.fp && tArtFpNow(s) && tArtFpNow(s) !== s.fp ? 'changed since' : '';
    const was = tlEl('tl-c-ctx')!.querySelector('details')?.open;
    // a thread the supervisor started (kit-108) says so in its header
    tlEl('tl-c-ctx')!.innerHTML = tlCtx(s, title, [t?.started_by === 'supervisor' ? 'From the supervisor' : '', note].filter(Boolean).join(' · '));
    // (the page's line, guarded: until kit-1761 fills sjCard the head is today's <details>, and tlCtx gives '' in a
    // question's view, so a head expanded before the view opened has no <details> to reopen; final-1 F1)
    if (was) { const d = tlEl('tl-c-ctx')!.querySelector('details'); if (d) d.open = true; }
    // (a live proposal on a question's thread: its last turn, the supervisor's)
    // a marked turn keeps its place in the box through a redraw (kit-270): no jump to the newest
    const mk = MARK.el && turns!.contains(MARK.el) && headU() === MARK.id ? MARK.el.getBoundingClientRect().top - turns!.getBoundingClientRect().top : null;
    turns!.innerHTML = t ? tlTurns(t, !qv) + (qv && live ? `<div class="tl-turn supervisor qv-prop"><div class="tl-text">Proposed: ${esc(tlProposal(t).outcome)}</div><div class="meta">Supervisor</div></div>` : '') : '';
    const box = tlEl('tl-c-text');
    if (box) (box as Loose).placeholder = qv ? 'Ask the supervisor about this question…' : check ? 'Not yet? Say what is still wrong' : live ? 'Not yet? Tell the supervisor what’s missing…' : t?.turns?.length ? 'Reply' : 'Message';
    const back = mk !== null ? turns!.querySelector(`.tl-turn[data-u="${CSS.escape(MARK.id)}"]`) : null;
    if (back) turns!.scrollTop += back.getBoundingClientRect().top - turns!.getBoundingClientRect().top - mk!;
    else turns!.scrollTop = turns!.scrollHeight;
  }
  tlMarkU();
  // each bubble's age, as of now, with no redraw of the chat
  for (const a of turns!.querySelectorAll('[data-age]') as Loose) { const w = thAgo(a.dataset.age) || 'now'; if (a.textContent !== w) a.textContent = w; }
  const said = !t ? '' : t.status === 'resolved' ? `Resolved${t.outcome ? `: ${t.outcome}` : ''}. Writing reopens it.` : tCardState(t, Date.now(), threadsPanelState.TL.typed[t.id] === 'held' && !askShown() ? true : threadsPanelState.TL.typed[t.id], threadsPanelState.TL.pane) ?? '';
  const line = said;
  // a live region: written only when the words change, so a poll with the same stage announces nothing
  const state = tlEl('tl-c-state');
  if (state!.textContent !== line) state!.textContent = line;
}
// Beside its pin, in page coordinates so it scrolls with the page; a thread whose home is the Inbox tab
// (in-threads, kit-100 spec §2.6) in the window's coordinates instead, fixed as the panel is; in the dock when
// its subject isn't on the page (or it has none); a bottom sheet on a narrow screen.
export function tlPlaceCard(t: Loose) {
  const card = tlEl('tl-card');
  // Not under a press: a card that grows near the bottom moves up, and the release would land elsewhere. The next draw places it.
  if (threadsPanelState.TL.pressed && card!.contains(threadsPanelState.TL.pressed)) return;
  // nor under the owner's pointer or focus while a page is up (kit-145): it would never rest on a page that moves
  if ((avStep as Loose).stays(t, card)) return;
  // in the window (kit-882): hung from its top, the card is capped by the room down to the window's bottom (8px in);
  // where its floors need more than that, it rises as far as they need (an 8px margin at the top), and a card standing on
  // the bottom (the dock, the sheet) grows up as far. A window with the stylesheet's cap of room changes nothing.
  card!.style.maxHeight = '';
  const fit = () => {
    const sheet = card!.classList.contains('sheet'), dock = card!.classList.contains('in-dock'), hung = !sheet && !dock;
    const low = innerHeight - (sheet ? 0 : dock ? 16 : 8), top = card!.getBoundingClientRect().top;
    if (hung && low - top < parseFloat(getComputedStyle((card as Loose)).maxHeight)) card!.style.maxHeight = `${Math.max(0, low - top)}px`;
    // past its bottom: the composer's end (the last of it), under the card's own padding and border
    const box = card!.getBoundingClientRect(), cs = getComputedStyle((card as Loose)), end = card!.querySelector(':scope > .tl-compose');
    const over = end ? end.getBoundingClientRect().bottom + parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth) - box.bottom : 0;
    if (!(over > 0.5)) return;
    const need = Math.min(box.height + over, low - 8);
    if (hung && box.top + need > low) card!.style.top = `${parseFloat(card!.style.top) - (box.top + need - low)}px`;
    card!.style.maxHeight = `${Math.ceil(need)}px`;
  };
  // what grows once the card is placed (the terminal's ask, drawn after it; a picture loading; a turn) fits it again
  // where it stands, on the next frame, under the pointer or focus too: a framed page can't make the card grow, and a
  // control that moved waits out its second before a press counts (kit-145). Its flex items are watched, from each place.
  (threadsPanelState.TL as Loose).fitting ??= typeof ResizeObserver === 'function' ? new ResizeObserver(() => requestAnimationFrame(() => {
    if (!card!.hidden && !card!.classList.contains('in-panel') && !(threadsPanelState.TL.pressed && card!.contains(threadsPanelState.TL.pressed))) fit();
  })) : null;
  const watch = () => {
    if (!(threadsPanelState.TL as Loose).fitting) return;
    (threadsPanelState.TL as Loose).fitting.disconnect();
    for (const e of [card, ...card!.querySelectorAll(':scope > *, #tl-c-note > div, .tl-words, .tl-addr > .row-inline')]) (threadsPanelState.TL as Loose).fitting.observe(e);
  };
  // a note a step opened whose element isn't showing on this view (kit-145): the stage's top right corner
  if (innerWidth >= 640 && (avStep as Loose).unseen(t)) {
    const st = $('av-stage')!.getBoundingClientRect();
    card!.classList.remove('sheet', 'in-dock', 'in-threads');
    card!.style.left = `${st.right - 8 - (card!.offsetWidth || 360) + scrollX}px`;
    card!.style.top = `${st.top + 8 + scrollY}px`;
    fit();
    watch();
    return;
  }
  // in the panel it is the slot's: nothing to place
  if (card!.classList.contains('in-panel')) { card!.classList.remove('sheet', 'in-dock', 'in-threads'); card!.style.left = ''; card!.style.top = ''; return; }
  // a thread whose home is the Inbox tab (kit-100 spec §2.6): fixed, in the window's coordinates, shown over the
  // panel at 900px and below; its subject's card (a draft's, found again once a render redrew it)
  const fixed = tlInboxHome(t ?? { subject: threadsPanelState.TL.draft.subject });
  // fixed before anything is measured: a card still absolute at its last place can widen the page, and the scrollbar
  // that brings moves the panel it is placed beside
  card!.classList.toggle('in-threads', fixed);
  // a page card parked at the window's top left first (kit-715 design change 5): left where it stood, uncapped, it can
  // run past the page's end, and the scrollbar that brings moves the panel it is placed beside; placed below, in this task
  if (!fixed) { card!.style.left = `${scrollX}px`; card!.style.top = `${scrollY}px`; }
  // a draft's Inbox card that a redraw replaced (a data read rewrites #questions and #answered): the same card again, by its id there
  if (threadsPanelState.TL.draft?.el && !threadsPanelState.TL.draft.el.isConnected && threadsPanelState.TL.draft.el.id) threadsPanelState.TL.draft.el = [$('questions'), $('answered')].map((b: Loose) => b?.querySelector(`:scope > [id="${CSS.escape(threadsPanelState.TL.draft.el.id)}"]`)).find(Boolean) ?? threadsPanelState.TL.draft.el;
  let r: Loose = null, el: Loose = null;
  if (t) { r = tlTargetRect(t.subject); el = r && t.subject?.kind === 'item' ? tlHome(t.subject) : null; }
  else if (threadsPanelState.TL.draft.el?.isConnected || fixed) { el = threadsPanelState.TL.draft.el?.isConnected ? threadsPanelState.TL.draft.el : tlHome(threadsPanelState.TL.draft.subject); r = tlVisible(el) ? el.getBoundingClientRect() : null; }
  else if (tlRowOf(threadsPanelState.TL.draft.subject)) r = tlTargetRect(threadsPanelState.TL.draft.subject);
  else if (threadsPanelState.TL.draft.subject) { const x = threadsPanelState.TL.draft.px - scrollX, y = threadsPanelState.TL.draft.py - scrollY; r = { left: x - 12, right: x + 12, top: y - 12, bottom: y + 12 }; }
  // beside its pin in the window left of the open panel (above 900px; below, the panel covers the page and the
  // card hides), never under the panel: tPlace is given the window narrowed by --threads-w (at least 640, since the
  // sheet is the whole window's), and the card is then kept inside that narrowed window
  const vw = innerWidth - (threadState.TH.th && innerWidth > 900 ? thWidth() : 0);
  // a subject in the Inbox tab: its box clipped to the panel's left edge, so the card opens just outside the panel
  // (named one by one: a DOMRect's sides are getters, which a spread doesn't copy)
  if (r && inInbox(el)) { const panelLeft = $('threads')!.getBoundingClientRect().left; r = { left: panelLeft, right: panelLeft, top: r.top, bottom: r.bottom, width: 0, height: r.height }; }
  const w = card!.offsetWidth || 360;
  let p = r ? (innerWidth < 640 ? { sheet: true } : tPlace(r, w, card!.offsetHeight || 420, Math.max(640, vw), innerHeight)) : { sheet: innerWidth < 640, dock: true };
  if (!p.sheet && !(p as Loose).dock) p = ({ ...p, left: Math.max(8, Math.min((p as Loose).left, vw - w - 8)) } as Loose);
  card!.classList.toggle('sheet', !!p.sheet);
  card!.classList.toggle('in-dock', !p.sheet && !!(p as Loose).dock);
  card!.style.left = p.sheet || (p as Loose).dock ? '' : `${(p as Loose).left + (fixed ? 0 : scrollX)}px`;
  card!.style.top = p.sheet || (p as Loose).dock ? '' : `${(p as Loose).top + (fixed ? 0 : scrollY)}px`;
  fit();
  watch();
}
// The pins and a floating card placed again where their subjects now are, nothing redrawn: on a scroll of #th-body,
// the panel's slide ending and a change of tab (kit-100 spec §2.6); a resize redraws the lot.
export function tlReplace() {
  tlPins();
  const card = tlEl('tl-card'), t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
  if (!card!.hidden && (t || (!threadsPanelState.TL.open && threadsPanelState.TL.draft))) tlPlaceCard(t);
}
// Each draft with when it was last written; one for a thread never started is let go after 7 days.
export const tlDraftGet = (key: Loose) => { const d = lsGet(tlDraftKey(key)); return typeof d === 'string' ? d : typeof d?.text === 'string' ? d.text : ''; };
export const tlDraftSet = (key: Loose, text: Loose) => (text ? lsSet(tlDraftKey(key), { text, at: Date.now() }) : lsDel(tlDraftKey(key)));
export function tlDraftPrune() {
  try {
    const pre = [tlDraftKey('new:'), tlDraftKey('pending-')];
    for (const k of Object.keys(localStorage)) if (pre.some((x: Loose) => k.startsWith(x)) && !(Date.now() - (lsGet(k)?.at ?? 0) < 7 * 86400000)) lsDel(k);
  } catch {}
}
export function tlBytes() { const n = tRoom((tlEl('tl-c-text') as Loose)!.value.trim()); const el = tlEl('tl-c-bytes'); el!.textContent = n > threadsCoreState.T_TURN_MAX * 0.8 ? `${n} / ${threadsCoreState.T_TURN_MAX} bytes` : ''; el!.classList.toggle('err', n > threadsCoreState.T_TURN_MAX); }
export function tlCard() {
  // the one card, kept by reference (kit-715): mounted in a question's view, it leaves the page whole when #questions is
  // rebuilt (inboxFill, on every data read), its words with it; put back in #tl before any lookup, then placed again
  const card = ((threadsPanelState.TL as Loose).cardEl ??= tlEl('tl-card'));
  const lost = !card.isConnected;
  if (lost) tlEl('tl')!.append(card);
  const open = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
  // a thread just started isn't in threads read before it was written: keep the card as it is until
  // a read begun after the send says it isn't there
  if (threadsPanelState.TL.open && !open) { if (threadsPanelState.TL.have <= threadsPanelState.TL.openAt) return; threadsPanelState.TL.open = null; }
  if (!open) { clearInterval(threadsPanelState.TL.polling); threadsPanelState.TL.polling = null; }
  // a question's view open (kit-715): its slot; a draft from a question's Ask (ask: its id) lives only in that view, any
  // other draft about it (a peek's Start a thread, a pin) goes in the view while it is open, else floats as before
  if (threadsPanelState.TL.draft?.ask && threadsPanelState.TL.draft.ask !== threadState.TH.i) threadsPanelState.TL.draft = null;
  const slot = qvSlot(), dq = threadsPanelState.TL.draft ? qvRef(threadsPanelState.TL.draft.subject) : null;
  // on its answer side (no thread open, no draft) the view's own thread: its turns, its composer hidden, no poll
  const t = open ?? (!threadsPanelState.TL.draft && slot ? qvThread(threadState.TH.i) : null);
  const qid = t ? qvOf(t) : threadsPanelState.TL.draft ? dq : null;
  const view = qid && qid === threadState.TH.i ? slot : null;
  // the view's card on its chat side (.qv-chatting) while its thread is open or its draft is up; Ask about this counted
  for (const c of ($('questions')?.children || []) as Loose) c.classList.toggle('qv-chatting', !!view && c.contains(view) && (!!open || !!threadsPanelState.TL.draft));
  const ask = slot?.parentElement?.querySelector(':scope > .qv-bar [data-qv-ask]');
  if (ask) { const w = qvAskWords(threadState.TH.i); if (ask.textContent !== w) ask.textContent = w; }
  if (!t && !threadsPanelState.TL.draft) {
    card.hidden = true;
    card.dataset.key = '';
    if (card.parentElement?.classList.contains('qv-chat-slot')) { tlEl('tl')!.append(card); card.classList.remove('in-panel'); card.setAttribute('role', 'dialog'); }
    return;
  }
  // in a question's view, in the panel or floating (kit-89 spec §2.4), by its parent: the one card moved only when its
  // place changes, since re-appending it would blur what it holds; in the panel it is part of the panel, not a dialog.
  // A question's thread or draft whose view isn't open floats beside the Inbox, as before kit-715 (tlInboxHome)
  const inPanel = !!view || (qid ? false : t ? tlInPanel(t) : !threadsPanelState.TL.draft.subject);
  const place = view ?? (inPanel ? $('th-card-slot') : tlEl('tl'));
  if (card.parentElement !== place) place!.append(card);
  if (inPanel !== card!.classList.contains('in-panel')) {
    card!.classList.toggle('in-panel', inPanel);
    if (inPanel) card!.removeAttribute('role'); else card!.setAttribute('role', 'dialog');
  }
  // an unsent draft is kept per subject, so words left on one goal don't appear on another
  const key = t ? t.id : `new:${tKey(threadsPanelState.TL.draft.subject) ?? 'none'}`;
  const was = card!.dataset.key || '';
  // a thread being started keeps its card as it is (the composer, its focus and caret): the draft becomes the
  // pending thread (and tlSend's onOk renames that to the id the server gave it), words typed meanwhile going with it
  if (was !== key && card!.querySelector('#tl-c-text') && was.startsWith('new:') && key.startsWith('pending-')) {
    card!.dataset.key = key;
    const words = (tlEl('tl-c-text') as Loose)!.value;
    lsDel(tlDraftKey(was));
    if (words) tlDraftSet(key, words);
    moveAttach(`tl:${was}`, `tl:${key}`);
  }
  if (card!.dataset.key !== key) {
    // the first words make the draft a thread, and the card its own: the composer keeps the focus
    const writing = document.activeElement?.id === 'tl-c-text';
    card!.dataset.key = key;
    card!.innerHTML = tlCardFrame();
    card!.querySelector('.tl-head [data-tl-close]').insertAdjacentHTML('beforebegin', copyLinkButton('thread', { icon: true }));
    // the composer's box takes the card's key, and its pills from the page's memory
    (tlEl('tl-c-text')!.closest('.dropbox') as Loose).dataset.drop = `tl:${key}`;
    drawPills(`tl:${key}`);
    (tlEl('tl-c-text') as Loose)!.value = tlDraftGet(key);
    tlBytes();
    threadsPanelState.TL.sig = '';
    threadsPanelState.TL.readyKey = '';
    threadsPanelState.TL.acts = '';
    // the frame is new: the supervisor's terminal question drawn in it now, not at the next read of the threads
    askDraw();
    if (writing) tlEl('tl-c-text')!.focus();
  }
  const cl = card!.querySelector('.tl-head [data-copy-link]');
  // hidden for a draft or a pending send by visibility, its box kept, so the × beside it never moves when it shows
  if (cl) cl.style.visibility = card!.dataset.key.startsWith('new:') || card!.dataset.key.startsWith('pending-') ? 'hidden' : '';
  card!.hidden = false;
  tlCardBody(t);
  tlChipDraw(t);
  tlSessionDraw(t);
  tlPlaceCard(t);
  // the composer had the focus when a rebuild took the card away (a forced redraw under it): it has it again
  if (lost && (threadsPanelState.TL as Loose).cardFocus && document.activeElement !== tlEl('tl-c-text')) tlEl('tl-c-text')?.focus({ preventScroll: true });
  // one card poll at a time, for the thread open: reads slower than 2 s don't pile up
  // not while presence is live: its changed reads the threads at once (presenceLive)
  if (open && !threadsPanelState.TL.polling) threadsPanelState.TL.polling = setInterval(() => { if (document.visibilityState !== 'visible' || !threadsPanelState.TL.open || threadsPanelState.TL.polled || presence.live()) return; threadsPanelState.TL.polled = true; tlRefresh().finally(() => { threadsPanelState.TL.polled = false; }); }, 2000);
}
export function tlDraw() { tlMarkRow(); tlCard(); thDraw(); tlPins(); (avNotes as Loose).draw(); askDraw(); presHere(); }
// The open thread's Settings row is marked (.tl-marked) while its card is open: Settings draws the mark.
export function tlMarkRow() {
  const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
  const key = tlSettingOf(t?.subject)?.key ?? null;
  if (key === settingsState.SET_MARK) return;
  settingsState.SET_MARK = key;
  drawSettings();
}
// The sessions other than the supervisor's stopped at a permission prompt, under its card: no buttons, the terminal answers them.
export function promptsHtml() {
  const ps = typeof threadsPanelState.TL !== 'undefined' ? threadsPanelState.TL.prompts ?? [] : [];
  if (!ps.length) return '';
  return `<div class="card ask" data-ask-sessions><div><i class="icon-triangle-alert" aria-hidden="true"></i> <b>${ps.length === 1 ? 'A session is' : `${ps.length} sessions are`} stopped at a permission prompt</b></div>
    <ul>${ps.map((x: Loose) => `<li><b>${esc(x.window)}</b>: <code style="overflow-wrap:anywhere">${esc(x.line)}</code></li>`).join('')}</ul>
    <div class="small muted">Answer ${ps.length === 1 ? 'it' : 'them'} in the terminal; the supervisor may clear one it can (supervisor.md §11).</div></div>`;
}
export function askHtml() {
  const q = askShown();
  if (!q) return '';
  if (q.kind !== 'menu') return `<div class="card ask" data-ask-kind="${esc(q.kind)}"><div><i class="icon-triangle-alert" aria-hidden="true"></i> <b>${q.kind === 'limit' ? 'The supervisor is stopped at a usage limit' : "The supervisor's terminal needs you"}</b></div>
    <pre class="ask-q">${esc(q.text || '(nothing readable)')}</pre>
    <div class="small muted">${q.kind === 'limit' ? 'Nothing to click here. With account rotation set up, the dashboard restarts it once an account has room; otherwise answer it in the terminal.' : 'This one has no buttons here: answer it in the terminal.'} Messages for the supervisor wait until it is answered; words in a thread never answer it.</div></div>`;
  const off = threadState.ASK.busy || !askArmed() || typeof q.token !== 'string';
  const escOk = askEscCancels(q.hint);
  return `<div class="card ask" data-ask="${esc(q.digest)}"><div><i class="icon-triangle-alert" aria-hidden="true"></i> <b>The supervisor's terminal is asking</b></div>
    <pre class="ask-q">${esc(q.question || '(no words above the options)')}</pre>
    <div class="ask-opts">${q.options.map((o: Loose) => `<button type="button" class="ghost" data-ask-option="${esc(o.n)}"${off || !(o.n >= 1 && o.n <= 9) ? ' disabled' : ''}>${esc(`${o.n}. ${o.label}`)}</button>`).join('')}${escOk ? `<button type="button" class="ghost" data-ask-esc${off ? ' disabled' : ''}>Esc</button>` : ''}</div>
    ${q.hint ? `<div class="small muted ask-hint">${esc(q.hint)}</div>` : ''}
    <div class="small muted">Your click sends that option's number${escOk ? ', or Esc,' : ''} to the terminal and nothing else. Words in a thread never answer it; they wait until it is answered.</div></div>`;
}
export function askDraw() {
  if (threadState.ASK.sent && (!threadState.ASK.q || threadState.ASK.q.digest !== threadState.ASK.sent || Date.now() - threadState.ASK.sentAt > 30000)) threadState.ASK.sent = null;
  const card = askHtml();
  const all = card + promptsHtml();
  // only when it changed: a card rewritten on every poll would drop a press on a button. The sessions'
  // prompts go where the Inbox is, not on a thread's card (which is the supervisor's).
  for (const id of ['ask-inbox', 'ask-threads', 'tl-c-ask']) { const html = id === 'tl-c-ask' ? card : all; const el = document.getElementById(id); if (el && ASK_DRAWN.get(el) !== html) { ASK_DRAWN.set(el, html); el.innerHTML = html; } }
}
// The question as a read of the threads has it: another one (or the same one back) arms its buttons a second later.
export function askSet(q: Loose) {
  const next = q && typeof q.digest === 'string' && (q.kind !== 'menu' || Array.isArray(q.options)) ? q : null;
  if (next?.digest !== threadState.ASK.q?.digest || next?.kind !== threadState.ASK.q?.kind) { threadState.ASK.since = Date.now(); if (next) setTimeout(askDraw, threadState.ASK_ARM_MS + 20); }
  // a read with no token (not this page's own) never takes away the one this page has
  threadState.ASK.q = next && threadState.ASK.q && next.digest === threadState.ASK.q.digest && !next.token && threadState.ASK.q.token ? { ...next, token: threadState.ASK.q.token } : next;
}
/* th-keys start */
// Ctrl+Enter (Cmd+Enter on a Mac) presses the main button of the box being edited; Enter and Shift+Enter
// are new lines. A box with no button is left alone, so its Enter is a new line too.
export function sendKey(e: Loose) {
  return e.key === 'Enter' && (MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.shiftKey && !e.altKey && !e.isComposing && e.keyCode !== 229;
}
export function submitOf(el: Loose) {
  const click = (btn: Loose) => (btn ? () => btn.click() : null);
  if (el?.id === 'tl-c-text') return click(document.querySelector('[data-tl-send]'));
  if (el?.id === 'tl-outcome') return click(document.querySelector('#tl-c-ready .cb-row > button'));
  if (el?.id === 'rv-decline-note') return click(document.querySelector('[data-rv-decline]'));
  if (el?.matches?.('textarea[data-overrule]')) return click(document.querySelector(`[data-overrule-send="${CSS.escape(el.dataset.overrule)}"]`));
  if (el?.matches?.('textarea[data-reason]')) return click(el.closest('[data-correct-form]')?.querySelector('[data-correct-send]'));
  if (el?.matches?.('textarea[data-know-note]')) return click(document.querySelector(`[data-know="${CSS.escape(el.dataset.knowNote)}"][data-status="accepted"]`));
  const card = el?.closest?.('[data-qcard]');
  if (el?.matches?.('textarea[data-secret]')) return click(card?.querySelector('[data-post-secrets]'));
  if (!el?.matches?.('textarea[data-q]')) return null;
  // a question card's box presses its card's own button, as a click would: Answer posts the pick and
  // the words, a review's note is sent back, a secrets card's is its Reply, a sensor's has none
  if (card?.querySelector('[data-post-secrets]')) return click(card.querySelector('[data-reply]'));
  return click(el.closest('[data-decline-form]')?.querySelector('[data-decline]') ?? card?.querySelector('[data-answer]') ?? card?.querySelector('[data-reply]'));
}
/* th-keys end */
export const tlSeenAt = (id: Loose) => (lsGet(TL_SEEN) || {})[id] || null;
export function tlSeen(t: Loose) { const m = lsGet(TL_SEEN) || {}; const last = t.turns.filter((u: Loose) => !u.pending).pop()?.at; if (last && m[t.id] !== last) { m[t.id] = last; lsSet(TL_SEEN, m); } }
// The pins: one numbered disc per subject on the page, at an item's top right corner or at the spot
// on its section, for open threads only, in page coordinates; a subject inside the fixed panel (the Inbox
// tab's cards: in-threads, kit-100 spec §2.6) in the window's coordinates. Placed again after every redraw, when
// the threads change and on a resize (and the Inbox tab's on its scroll, tlReplace); a subject that isn't drawn
// gets none (the dock still lists it).
export function tlPins() {
  const box = tlEl('tl-pins');
  // what a read set off by changed brought is marked when it lands, drawn or not (presenceLive)
  liveSettle();
  let arrived = false;
  const pins = tPins(threadsPanelState.TL.threads).map((g: Loose) => {
    // a spot in a framed page is the stage's to pin (tsPins), in the frame's own coordinates
    if (g.subject.kind === 'artifact' || g.subject.kind === 'preview') return null;
    const r = tlTargetRect(g.subject);
    if (!r) return null;
    const corner = g.subject.kind === 'item' || !!tlRowOf(g.subject);
    let x = corner ? r.right - 10 : r.left + 1, y = corner ? r.top - 10 : r.top + 1;
    // a subject inside the fixed panel (a question in the Inbox tab, kit-100 spec §2.6): its pin fixed, in the
    // window's coordinates, over the panel; none once the subject is out of #th-body's visible box, and kept
    // inside that box, never over the tab bar
    const fixed = g.subject.kind === 'item' && !!tlHome(g.subject)?.closest('#threads');
    if (fixed) {
      const b = $('th-body')!.getBoundingClientRect();
      if (r.bottom < b.top + 11 || r.top > b.bottom - 11) return null;
      y = Math.min(Math.max(y, b.top), b.bottom - 22);
    } else { x += scrollX; y += scrollY; }
    // a thread someone else started that came on presence's changed (presenceLive)
    const arr = g.ids.some((id: Loose) => liveIs(`t:${id}`));
    arrived ||= arr;
    return { id: g.ids[g.ids.length - 1], cls: `tl-pin${g.ids.includes(threadsPanelState.TL.open) ? ' on' : ''}${fixed ? ' in-threads' : ''}${arr ? ' tl-arrived' : ''}`, left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, label: `Thread ${g.n}${g.ids.length > 1 ? `, and ${g.ids.length - 1} more on this` : ''}${arr ? ', just now' : ''}`, html: `${g.n}${g.ids.length > 1 ? `<sup>${g.ids.length}</sup>` : ''}` };
  }).filter(Boolean);
  tlPinsInto(box, pins, tlHeld);
  if (arrived) liveFlashSoon();
  tsWatch();
  tsPins();
}
// An open thread's one state, by kit-84's rule (the hub's threads: { you, waiting, ready }), so the button
// here and the hub's tab agree: ready to accept, else your move (the supervisor spoke last, or no turns),
// else waiting on the supervisor. The owner's pending presses are laid over TL.threads, so a send moves it.
export const tState = (t: Loose) => (t.ready || tNoteState(t) === 'check' ? 'ready' : t.waiting === 'nobody' ? 'news' : t.waiting === 'owner' ? 'you' : t.waiting === 'session' ? 'with' : 'wait');
// A + draft sent: once the threads have its id, it is the panel's thread in the URL, a new entry (so Back goes
// to the list the + was pressed on), the focus left where it is (spec §2.4).
export function thAdopt() {
  const id = threadState.TH.adopt;
  if (!id || String(id).startsWith('pending-') || !threadsPanelState.TL.raw.some((x: Loose) => x.id === id)) return;
  threadState.TH.adopt = null;
  if (threadsPanelState.TL.open === id && threadState.TH.th && threadState.TH.t !== id) thGo({ th: threadState.TH.th, t: id });
}
// The supervisor's proposal, as the resolve side shows it above the outcome box (kit-714); none, nothing.
export const tlReady = (t: Loose) => { const p = tlProposal(t); return p ? `<div class="tl-proposal"><div class="tl-proposal-by">The supervisor proposes</div>${esc(p.outcome)}</div>` : ''; };
// The resolve side (kit-714, D3, D11): Back at its top left, the proposal, the outcome box with one button to its
// right and, under it, the bytes left. The button reads Accept (data-tl-accept) or Resolve (data-tl-resolve-go), as
// tlBarBtn keeps it. Declining is Back, then a turn.
export const tlResolveForm = (t: Loose) => `<div class="tl-ready"><div class="tl-res-h"><button type="button" class="ghost" data-tl-resolve-cancel><i class="icon-arrow-left" aria-hidden="true"></i>Back</button></div>${tlReady(t)}${tlOpenWarn(t, (q: Loose) => !!dataAnswered(q.id))}${compoundBox({ key: `res:${t.id}`, field: `<textarea id="tl-outcome" rows="1" placeholder="${tlProposal(t) ? 'Accept, or write your own outcome' : 'The outcome, in a line'}"></textarea>`, button: tlProposal(t) ? '<button type="button" data-tl-accept>Accept</button>' : '<button type="button" data-tl-resolve-go>Resolve</button>' })}<div class="small dim" id="tl-res-bytes"></div></div>`;
// The outcome as the server takes it is cut by cutOutcome (lib/thread-rules). Resolve: with files in the box, they go
// first as the owner's turn (thread-resolve takes none; ruling m-20261130-011910780), and the thread is resolved
// only once the server took that turn. A refused turn resolves nothing: the form opens again with what was typed and
// the files.
// The resolve side's Resolve (kit-714; Accept is data-tl-accept's, threads-layer): past 300 bytes nothing is sent; files
// with an empty box resolve with the proposal's words.
export async function tlResolve(t: Loose) {
  const key = `res:${t.id}`, typed = (tlEl('tl-outcome') as Loose)?.value ?? '', outcome = cutOutcome(typed);
  if (tlOutBytes(typed) > TL_OUT_MAX) { const err = tlEl('e-tl'); if (err) err.textContent = `An outcome is at most ${TL_OUT_MAX} bytes: shorten it.`; return; }
  const s = sendable(key) as Loose;
  if (s.why) { const err = tlEl('e-tl'); if (err) err.textContent = s.why; return; }
  if (!s.files.length) return void tlAct('thread-resolve', { id: t.id, outcome: outcome || undefined });
  const proposed = tlProposal(t)?.outcome;
  const taken = takeAttach(key);
  const ok = await tlAct('thread-say', { id: t.id, text: outcome || filesWords(s.files.length), files: s.files, ...tShown(t) });
  if (ok) return void tlAct('thread-resolve', { id: t.id, outcome: outcome || proposed || undefined });
  threadsPanelState.TL.resolving = true;
  tlDraw();
  const f = tlEl('tl-outcome') as Loose;
  if (f) f.value = typed;
  putAttach(key, taken);
}
// One request at a time, as a send is: a double click resolves (or accepts) once.
export function tlAct(action: Loose, body: Loose) {
  const err = tlEl('e-tl');
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === body.id);
  // Not yet is a turn like any other; resolve, accept and reopen change the thread's status
  const status = ({ 'thread-resolve': 'resolved', 'thread-accept': 'resolved', 'thread-accept-addressed': 'resolved', 'thread-reopen': 'open' } as Loose)[action] ?? null;
  const p = status ? { thread: body.id, real: body.id, status, confirmed: false } : { thread: body.id, real: body.id, turn: (tPendingTurn as Loose)(body.text, new Date().toISOString(), body.files), had: t ? tHad(t, body.text) : 0, confirmed: false };
  const wasOpen = threadsPanelState.TL.open;
  // a thread still being started has no name to act on yet
  if (!t || String(t.id).startsWith('pending-')) return Promise.resolve(false);
  // a second click on the same act while the first is on its way is the same act
  if (threadsPanelState.TL.pend.some((x: Loose) => !x.confirmed && x.thread === body.id && (status ? x.status === status : x.act && x.turn.text === body.text))) return Promise.resolve(false);
  if (!status) (p as Loose).act = true;
  return press(`tl:${body.id}`, {
    build: () => ({ action, body }),
    apply: () => {
      if (err) err.textContent = '';
      threadsPanelState.TL.pend.push(p);
      threadsPanelState.TL.resolving = false;
      // a floating card closes; a thread in the panel stays shown, with Reopen, until the owner goes back (spec §4)
      const floating = status === 'resolved' && !(t && tlInPanel(t) && t.id === threadsPanelState.TL.open);
      if (floating) threadsPanelState.TL.open = null;
      tlRelay();
      tlDraw();
      // the card the route opened (its t in the page head in force) closed: t taken away, a new entry (spec §2.5)
      if (floating && t && threadState.TH.t === t.id && !location.hash.startsWith('#talk/')) thGo({ th: threadState.TH.th, t: null });
    },
    undo: () => { threadsPanelState.TL.pend = threadsPanelState.TL.pend.filter((x: Loose) => x !== p); if (status === 'resolved') threadsPanelState.TL.open = wasOpen; tlRelay(); tlDraw(); },
    onOk: () => {
      p.confirmed = true;
      tlRefresh();
      // the one toast a thread card's act gives (the design's Which goes where): Undo is the Reopen button's own act
      if (status === 'resolved') toast('Thread resolved', { undo: { run: () => { const n = threadsPanelState.TL.threads.find((x: Loose) => x.id === body.id); return tlAct('thread-reopen', { id: body.id, ...(n ? tShown(n) : {}) }); } } });
    },
    // refused (the note changed): read again, so the card shows the note as it is now; the words stay
    // (tlRefresh, the page's global, as index.html calls it: expose() registers it and A12 wraps it to count this read; kit-1103)
    restore: () => { if (action.startsWith('thread-accept')) (window as Loose).tlRefresh(); },
    errId: 'tl',
    // Open: the card's button for this act again, else its composer
    open: () => {
      const sel = ({ 'thread-resolve': '[data-tl-resolve-go]', 'thread-accept': '[data-tl-accept]', 'thread-accept-addressed': '[data-tl-accept]', 'thread-reopen': '[data-tl-reopen]', 'thread-say': '[data-tl-notyet]' } as Loose)[action];
      const c: Loose = (sel && [...document.querySelectorAll(`#tl-card ${sel}`)].find((x: Loose) => !x.disabled && x.getClientRects().length)) || tlEl('tl-c-text');
      if (c) { c.scrollIntoView({ block: 'center' }); c.focus({ preventScroll: true }); }
    },
    // the card shows what happened (resolved, reopened, the turn), and a toast at the foot would lie over its Send
    saved: false,
  });
}
// ---- the stage's lens (spec §4, §6): what is where in the framed page ----
// the stage's frame: a preview's lens has its own, with its own origin (pv-frame); an artifact's, av-frame
export const tsFrame = () => (viewerState.TS.kind === 'preview' ? $('pv-frame') : $('av-frame'));
export const tsOn = () => !!viewerState.TS.kind && !$('artifact-view')!.hidden;
// To the lens on the stage. An artifact's frame has an opaque origin, so '*', and the artifact's own
// scripts see these too: string ids, points and anchors from the log, never the owner's words (decision 7).
export function tsPost(m: Loose) { const w = (tsFrame() as Loose)?.contentWindow; if (!w || !viewerState.TS.kind) return; try { w.postMessage({ lens: 1, ...m }, viewerState.TS.target); } catch {} }
// The overlay up (Shift, from either side, or pin mode) or down (Shift up, Esc): while it is up the
// pointer over the frame is the layer's, and the frame gets its clicks back when it goes.
export function tsRaise(on: Loose) {
  viewerState.TS.raised = !!on && tsOn();
  $('av-over')!.hidden = !viewerState.TS.raised;
  if (!viewerState.TS.raised) { viewerState.TS.hit = null; viewerState.TS.last = null; if (!threadsPanelState.TL.pin) tlHide(); }
}
// A thread's subject for a spot on the stage: where the owner pointed, and the lens's anchor there
// when it has one (none: no lens, an older kit, a page that ignores it, or an answer about somewhere
// else), so the pin can be drawn at the point either way (spec §4 step 3). A note with no element
// the lens can find again (no anchor, or none with a selector) keeps the view it was placed on in its
// path (file#hash); one past the path cap keeps the plain file (on every view, as an old note) rather
// than a cut hash. An element's note follows its element, so its path is the file.
export function tsSubject(anchor: Loose, x: Loose, y: Loose) {
  const point = { x: Math.round(x), y: Math.round(y) };
  if (viewerState.TS.kind === 'artifact') {
    const file = viewerState.TS.path || 'index.html';
    const path = viewerState.TS.hash && !anchor?.selector && tBytes(file + viewerState.TS.hash) <= threadsCoreState.T_CAPS.path ? file + viewerState.TS.hash : file;
    return { kind: 'artifact', slug: viewerState.TS.slug, at: viewerState.TS.at, ...(viewerState.TS.fp ? { fp: viewerState.TS.fp } : {}), path, ...(anchor ? { anchor } : {}), point };
  }
  // a preview's route, viewport and last errors are its app's, as its lens said them
  if (viewerState.TS.kind === 'preview') return { kind: 'preview', name: viewerState.TS.name, ...(viewerState.TS.route ? { route: viewerState.TS.route } : {}), ...(viewerState.TS.viewport ? { viewport: viewerState.TS.viewport } : {}), ...(anchor ? { anchor } : {}), point, ...(viewerState.TS.errors?.length ? { errors: viewerState.TS.errors } : {}) };
  return null;
}
// One redraw of it a frame, however many answers or moves come in it.
export function tsRedraw() {
  if (viewerState.TS.drawPending) return;
  viewerState.TS.drawPending = true;
  requestAnimationFrame(() => { viewerState.TS.drawPending = false; if (viewerState.TS.raised) tsShowHit(); });
}
// The outline and chip for the lens's latest answer, at the pointer.
export function tsShowHit() {
  const l = viewerState.TS.last;
  const a = viewerState.TS.hit?.anchor;
  const s = l && tsSubject(a, l.x, l.y);
  if (!s) return;
  const fr = tsFrame()!.getBoundingClientRect();
  const r = a?.rect ? { left: fr.left + a.rect.x, top: fr.top + a.rect.y, width: a.rect.w, height: a.rect.h } : { left: l.cx - 12, top: l.cy - 12, width: 24, height: 24 };
  tlMark(r, !a?.rect, tFrameTitle(s), l.cx, l.cy);
}
// Where a pointer event is, in the frame's coordinates and the window's.
export const tsAt = (e: Loose) => { const fr = tsFrame()!.getBoundingClientRect(); return { x: e.clientX - fr.left, y: e.clientY - fr.top, cx: e.clientX, cy: e.clientY }; };
// A click (a mouse) or a lift (a finger, a pen) starts a thread on what the lens says is there, given
// 150 ms (TS.waitMs) to answer this event's own question, else on the point; nothing is written until the owner
// writes, and then only through tFit.
export async function tsPick(e: Loose) {
  if (!e.isTrusted) return;
  e.preventDefault();
  e.stopPropagation();
  // the parent's own event says whether Shift is down: an overlay a page raised is no pin
  if (!e.shiftKey && !threadsPanelState.TL.pin) { tsRaise(false); return; }
  const at = tsAt(e);
  const id = tsMint(at.x, at.y);
  tsPost({ type: 'hit', id, x: at.x, y: at.y });
  const reply = await new Promise((resolve: Loose) => {
    const timer = setTimeout(() => { viewerState.TS.waiters.delete(id); resolve(null); }, viewerState.TS.waitMs);
    viewerState.TS.waiters.set(id, (v: Loose) => { clearTimeout(timer); viewerState.TS.waiters.delete(id); resolve(v); });
  });
  // the page it pointed at went (a load, another artifact) before the answer came: nothing starts
  if ((reply as Loose)?.gone) return;
  const s = tsSubject((reply as Loose)?.anchor ?? null, at.x, at.y);
  tsRaise(threadsPanelState.TL.pin);
  tlHide();
  if (s) tlStart({ subject: s, title: tFrameTitle(s), x: at.cx, y: at.cy });
}
// What a lens says redraws the layer once a frame, however much of it comes (each redraw counted in TS.draws).
export function tsDrawSoon() {
  if (viewerState.TS.pinsPending) return;
  viewerState.TS.pinsPending = true;
  requestAnimationFrame(() => { viewerState.TS.pinsPending = false; viewerState.TS.draws++; tsBar(); tlDraw(); });
}
// Each page the stage's frame loads is asked what it is: its lens answers ready. The other frame's
// loads (one let go of) are nothing to the stage. Every load of a src after the frame's first is a move of the
// frame's own (a link in it, the Reload button), counted for the close.
export function avFrameLoad(e: Loose) {
  if (e.target !== tsFrame()) return;
  if (e.target.hasAttribute('src')) {
    const n = (viewerState.AV_LOADS.get(e.target) ?? 0) + 1;
    viewerState.AV_LOADS.set(e.target, n);
    if (n > 1) viewerState.AV_NAVS++;
  }
  viewerState.AV_FRAME_ESC = false;
  tsForget(); viewerState.TS.ready = false; viewerState.TS.path = null; viewerState.TS.hash = ''; viewerState.TS.watch = ''; viewerState.TS.rects.clear(); tsPins(); tsPost({ type: 'hello' });
}
