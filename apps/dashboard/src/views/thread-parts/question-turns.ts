// thread-parts@1 (kit-1758): a thread's question in its card's bar and its answers among the turns, filled by kit-1761:
// index.html's qt-asks region (qaHere, qaOf, qaHead, qaBar, qaTurn and its click listener, which bootQuestionTurns adds).
// index.html's TL, DATA and ANSWERED are threadsPanelState.TL, shell.DATA and attachmentsState.ANSWERED.
// A part reads its imports inside its functions, never at load: the seam tests load it with its imports faked
// (test/lib/load-part.mjs). So qaTurn, which a test calls, is exposed by bootQuestionTurns, run once by thread's client.
// UNFILLED stays, empty: the seam test reads it.
import { detailOptions } from '../../lib/words-plain';
import { qNowAnswer, qOwnPick } from '../../lib/thread-rules';
import { thAgo } from '../../lib/threads-panel-rules';
import { expose } from '../../shared/compat';
import { attachmentsState } from '../attachments/state';
import { esc } from '../shell';
import { shell } from '../shell/state';
import { tlDraw } from '../thread';
import { dataAnswered, tlEl } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { questionCard, when } from '../words';
import { wordsState } from '../words/state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

/* qt-asks start */
// Questions in any thread (kit-716; design question-threads.md, "Questions in any thread"; D6): a thread where the
// supervisor asked questions (thread ask) shows the oldest one answerable here in its pinned bar, headed "Question k of
// n"; the chat leaves out every question answerable here, and folds each answered one in as a You picked card.
// Answerable here: open in the thread's read, not answered on this page, its Inbox data read, and not a review or a
// secrets question (those stay in the chat, answered in the Inbox, as tlQuestion draws them)
function qaHere(q: Loose) {
  if (q.status !== 'open' || attachmentsState.ANSWERED.has(q.id)) return false;
  const d = ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === q.id);
  return !!d && d.kind !== 'review' && !(d.secrets || []).length;
}
// The question a thread's bar asks: the first answerable here, in the order asked; null for none
export function qaOf(t: Loose) { return (t?.questions || []).find(qaHere) ?? null; }
// Its heading: its place among every question asked in the thread
export function qaHead(t: Loose, q: Loose) { const all = t.questions || []; return `Question ${all.indexOf(q) + 1} of ${all.length}`; }
// The bar: the Inbox card's thread copy (questionCard with copy true: its t- ids) re-laid as one bar: its context, less
// the subject line and the card head (the thread's head and the heading stand for them), at the top of the bar's
// middle; the heading; and the bar's own Ask about this, which swaps to this thread's chat (qAnswer's would open the
// question's own thread). The bar keeps its id t-qa-<id> and data-qcard, so the answer listeners find it alone.
export function qaBar(t: Loose, q: Loose) {
  const d = ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === q.id);
  if (!d) return '';
  const tpl = document.createElement('template');
  tpl.innerHTML = questionCard(d, (shell.DATA as Loose).ooda, Object.fromEntries(((shell.DATA as Loose)?.ooda?.reasons || []).map((r: Loose) => [r.id, r.means])), true).trim();
  const card = tpl.content.firstElementChild, ctx = card?.querySelector(':scope > .qv-ctx'), bar = card?.querySelector(':scope > .qv-bar');
  if (!bar) return '';
  if (ctx) {
    ctx.querySelectorAll(':scope > .qv-subject, :scope > .card-head').forEach((e: Loose) => e.remove());
    ctx.classList.add('qa-ctx');
    bar.querySelector(':scope > .qv-body')?.prepend(ctx);
  }
  const head = bar.querySelector(':scope > .qv-head') as Loose;
  head.querySelector(':scope > b').textContent = qaHead(t, q);
  head.insertAdjacentHTML('beforeend', '<button type="button" class="ghost" data-qa-chat>Ask about this</button>');
  return bar.outerHTML;
}
// A turn that asks, as the chat draws it (tlTurns, with fold): '' for a question answerable here (the bar's, or one
// waiting its turn); for an answered one (this page's ANSWERED, the thread's read, or the page's ooda.answered) the
// You picked card and the time it sorts at ({ at, html }); null for any other, drawn as before. The answer is
// ANSWERED's, else the thread's, else the page's; "answered <where>" is left out while only ANSWERED knows it.
export function qaTurn(t: Loose, u: Loose) {
  const q = (t.questions || []).find((x: Loose) => x.id === u.question);
  if (!q) return null;
  if (qaHere(q)) return '';
  // a review or secrets question stays as the chat drew it; answered, its kind is in the page's answered list
  const page = dataAnswered(q.id);
  const d = ((shell.DATA as Loose)?.questions || []).find((x: Loose) => x.id === q.id) ?? page;
  if (d && (d.kind === 'review' || (d.secrets || []).length)) return null;
  // a detail question nobody answered, closed (still open in the thread's read): drawn as tlDone draws it,
  // closed unanswered or set aside, never a "You picked:" with nothing after it (round 14, AB F2)
  if (page?.detail_closed && !attachmentsState.ANSWERED.has(q.id)) return null;
  if (!(attachmentsState.ANSWERED.has(q.id) || q.status === 'answered' || page)) return null;
  // a detail question's answer now (its latest word), not the first one it replaced
  const answer = attachmentsState.ANSWERED.get(q.id) ?? (page?.detail ? qNowAnswer(page) : q.detail ? qNowAnswer(q) : null) ?? q.answer ?? page?.answer ?? '';
  const channel = q.status === 'answered' ? q.channel : page?.channel;
  const at = (q.status === 'answered' ? q.answered_at : null) ?? page?.answered_at ?? new Date().toISOString();
  const where = channel && (wordsState.CHANNEL_WORDS as Loose)[channel] ? ` · answered ${(wordsState.CHANNEL_WORDS as Loose)[channel]}` : '';
  // round 15 (AD3): "You picked" only for the owner's own pick (one just sent here: an option, with any words after it)
  const det = d?.detail || q.detail;
  const own = !det || (attachmentsState.ANSWERED.has(q.id) ? detailOptions(d ?? {}).some((l: Loose) => answer === l || String(answer).startsWith(`${l} — `)) : qOwnPick(page ?? q));
  const html = `<div class="tl-turn owner qa"><div class="qa-picked"><div class="qa-pq">${esc(q.question)}</div><div class="qa-pa">${esc(own ? `You picked: ${answer}` : attachmentsState.ANSWERED.has(q.id) ? `You said: “${answer}”` : answer)}</div></div><div class="meta">You${esc(where)} · <span data-age="${esc(at)}" title="${esc(when(at))}">${esc(thAgo(at) || 'now')}</span></div></div>`;
  return { at, html };
}
export function bootQuestionTurns(): void {
  expose('qaTurn', qaTurn);
  // Ask about this: the thread's chat (its reply side, never the resolve side), with Back to the question; Back: the
  // question again; an answer pressed in the bar: the card drawn again once the answer listener has marked it, so the
  // next question (or the reply side) shows at once
  document.addEventListener('click', (e: Loose) => {
    if (e.target.closest?.('[data-qa-chat]')) {
      (threadsPanelState.TL as Loose).askChat = (threadsPanelState.TL as Loose).open;
      (threadsPanelState.TL as Loose).barSide = 'reply';
      (threadsPanelState.TL as Loose).resolving = false;
      tlDraw();
      return void setTimeout(() => tlEl('tl-c-text')?.focus(), 0);
    }
    if (e.target.closest?.('[data-qa-back]')) {
      (threadsPanelState.TL as Loose).askChat = null;
      (threadsPanelState.TL as Loose).resolving = false;
      return void tlDraw();
    }
    // kit-1761: the answer listener (views/data/boot.ts) is added before this one here, and the page's after; it marks
    // the bar answered, replacing the pressed button, so the press is found on the event's path, as it was dispatched
    if (e.target.closest?.('[data-answer]') && e.composedPath().some((n: Loose) => n.id === 'tl-c-qa')) setTimeout(() => tlDraw(), 0);
  });
}
/* qt-asks end */
