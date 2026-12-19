// kit-1113: a thread's bottom bar (kit-714, 7aa5681a): index.html's qt-bar region (the resolve side's one button, the
// bytes left, the proposal the bar offers, the side's pills watched) and its qt-stream region (the typing dot, and
// kit-718's reply in parts), in index.html's words. Their callers are thread's card code (tlTurns, tlCardBody,
// tlResolve), so thread owns them. The two listeners index.html adds at load go in bootThreadBar(), which bootThread()
// runs last (APPS.md, apps-src@2: a view's module starts no work at its top level). TL's barSide is a property kit-714
// adds at run time, outside TL's shape, so it is written through a Loose cast (APPS.md, Cross-view state).
import { tlEl } from '../../lib/threads-panel-rules';
import { ATTACH } from '../attachments/pills';
import { esc } from '../shell';
import { tlDot } from '../thread-parts/session-line';
import { tBytes } from '../threads-core';
import { threadsPanelState } from '../threads-panel/state';
import { qblock, when } from '../words';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

/* qt-bar start */
// The resolve side's one button (kit-714, D3): Accept while the supervisor proposes, the box is empty and no file is
// added; Resolve otherwise. Under the box, the bytes left once 60 or fewer remain; past 300 (the server's lineOk, after
// newlines become spaces) the button is off and tlResolve refuses.
export const TL_OUT_MAX = 300;
// The proposal the bar offers: never an artifact note's mark to check, which has its own block (.tl-addr) and its own
// Resolve, held until it has been read (kit-145)
export function tlProposal(t: Loose) { return t?.ready && !(t.check && t.subject?.kind === 'artifact') ? t.ready : null; }
export function tlOutBytes(s: Loose) { return tBytes(String(s ?? '').replace(/[\r\n]+/g, ' ').trim()); }
export function tlBarBtn() {
  const f = tlEl('tl-outcome') as Loose, b = document.querySelector('#tl-c-ready .cb-row > button') as Loose;
  if (!f || !b) return;
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open);
  const files = (ATTACH.get(`res:${t?.id}`) || []).length > 0;
  const accept = !!tlProposal(t) && !f.value.trim() && !files;
  if (b.textContent !== (accept ? 'Accept' : 'Resolve')) b.textContent = accept ? 'Accept' : 'Resolve';
  // what a press does is threads-layer's: data-tl-accept posts thread-accept at the proposal's time, data-tl-resolve-go
  // calls tlResolve
  if (b.hasAttribute('data-tl-accept') !== accept) { b.toggleAttribute('data-tl-accept', accept); b.toggleAttribute('data-tl-resolve-go', !accept); }
  const left = TL_OUT_MAX - tlOutBytes(f.value);
  const say = left > 60 ? '' : left >= 0 ? `${left} bytes left` : `${-left} bytes over`;
  const el = tlEl('tl-res-bytes');
  if (el && el.textContent !== say) { el.textContent = say; el.classList.toggle('err', left < 0); }
  if (b.disabled !== left < 0) b.disabled = left < 0;
}
// a file added or taken away redraws the side's pills: the words follow
let tlBarObs: Loose = null;
export function tlBarWatch(el: Loose) {
  if (!el || typeof MutationObserver !== 'function') return;
  tlBarObs ??= new MutationObserver(() => tlBarBtn());
  tlBarObs.disconnect();
  tlBarObs.observe(el, { childList: true, subtree: true });
}
// index.html's two listeners of this region, added in its order
export function bootThreadBar() {
  document.addEventListener('input', (e: Loose) => { if (e.target.id === 'tl-outcome') tlBarBtn(); });
  // Back (D11) is the reply box until the card opens again, its draft focused: set before the click's own handler
  // (threads-layer) redraws
  document.addEventListener('click', (e: Loose) => {
    if (!e.target.closest?.('#tl-c-ready [data-tl-resolve-cancel]')) return;
    (threadsPanelState.TL as Loose).barSide = 'reply';
    setTimeout(() => (tlEl('tl-c-text') as Loose)?.focus(), 0);
  }, true);
}
/* qt-bar end */
/* qt-stream start */
// The typing dot (kit-714, D8): while /api/threads' working record says a session is responding to the thread's
// newest owner turn (tCardState's words), the chat ends in three dots; the words stay the state line's, for a screen
// reader. kit-718 (QT-S7): a reply handed over in parts (kit-797's partial, parts, part_at) is drawn before the dot as
// the replier's bubble, its words through qblock; at 60 s with no new part it reads "stopped writing" with no dot; a
// reply whose holder died (kit-797's unfinished mark) says so in one muted line; the turn, once written, replaces it.
// Only a record for the newest owner turn with nothing newer than the record after it counts (tCardState's terms).
// The html carries no clock words (its age is a data-age span tlCardBody fills), so tlCardBody's redraw sig changes
// only on a new part, on stopping, or on the mark.
export const TL_STOPPED_MS = 60000;
// (tlDot, whether a session is replying now, is thread-parts' session-line's: kit-1758's seam, filled by kit-1769)
export function tlTyping(t: Loose) {
  if (!t || t.status === 'resolved') return '';
  const dot = tlDot(t) ? '<div class="tl-turn supervisor tl-typing" aria-hidden="true"><span class="tl-dots"><i></i><i></i><i></i></span></div>' : '';
  const working = (threadsPanelState.TL as Loose).working;
  const w = working && typeof working === 'object' && Object.hasOwn(working, t.id) ? working[t.id] : null;
  const turns = t.turns ?? [];
  const o = turns.findLastIndex((x: Loose) => x.by === 'owner');
  const wAt = Date.parse(w?.at ?? '');
  const counts = !!w && o >= 0 && !!turns[o].id && w.turn === turns[o].id && turns.slice(o + 1).every((x: Loose) => x.by !== 'owner' && Date.parse(x.at) < wAt);
  if (!counts) return dot;
  if (w.stage === 'unfinished') return '<div class="tl-unfinished" data-tl-unfinished>A reply was started and not finished.</div>';
  if (w.stage !== 'responding' || typeof w.partial !== 'string' || !w.partial || typeof w.part_at !== 'string') return dot;
  const stopped = Date.now() - Date.parse(w.part_at) > TL_STOPPED_MS;
  const name = w.by === 'responder' ? 'Responder' : 'Supervisor';
  const meta = stopped ? `stopped writing <span data-age="${esc(w.part_at)}" title="${esc(when(w.part_at))}"></span>` : 'writing';
  return `<div class="tl-turn supervisor" data-tl-partial><div class="tl-text ctx">${qblock(w.partial)}</div><div class="meta">${name} · ${meta}</div></div>${stopped ? '' : dot}`;
}
/* qt-stream end */
