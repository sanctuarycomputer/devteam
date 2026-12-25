// page-parts@1 (kit-1759) and thread-parts@1 (kit-1758): the subject card, filled by kit-1761, index.html's qt-subject
// region but for the pin's crop (crop.ts): SJ_PEEK_KINDS, sjOf, sjPeek, sjCard, qHasSubject and the feed chip's
// listener (bootSubjectCard). qSubject is lib/words-plain.ts's, which calls sjCard and qHasSubject through words' wire.
// index.html's TL, DATA and VIEWER are threadsPanelState.TL, shell.DATA and viewer().
// A part reads its imports inside its functions, never at load: the seam tests load it with its imports faked
// (test/lib/load-part.mjs). So sjOf, which tests call, is exposed by bootSubjectCard, which thread's client runs once.
// UNFILLED and THREAD_UNFILLED stay, empty: the seam tests read them.
import { expose } from '../../shared/compat';
import { thAgo } from '../../lib/threads-panel-rules';
import { goalStateOf } from '../goals/cards';
import { fmtDay } from '../peeks';
import { peeksState } from '../peeks/state';
import { esc } from '../shell';
import { shell, viewer } from '../shell/state';
import { tPins, tWhere } from '../threads-core';
import { dataAnswered, tlHome } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { cap, qplain, ticketMap } from '../words';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];
export const THREAD_UNFILLED: readonly string[] = [];

// kept, called by words' and thread's wire.ts (kit-1759, kit-1758): the card reads its names by import now
export function wireSubjectCard(_o: { esc: Loose; tlink: Loose; data: () => Loose }) {}
export function wireSubjectHead(_o: { esc: Loose; words: Loose; tWhere: Loose }) {}

/* qt-subject start */
// The subject card (kit-717): what a thread or question is about, one card at its top that opens the subject's side
// peek (a page spot has none: its card opens its thread beside the spot). Titles come back raw, the meta line as
// HTML already escaped (fmtDay's result is); sjCard escapes the rest. Every DATA read is guarded: the viewer has none.
const SJ_PEEK_KINDS: Loose = { lesson: 'lesson', problem: 'problem', decision: 'decision', act: 'act', observation: 'observation', planner: 'planner', question: 'q' };
export function sjOf(s: Loose, t: Loose, fallback: Loose = '') {
  if (!s) return null;
  const enc = encodeURIComponent;
  const pins = (threadsPanelState.TL as Loose)?.threads ? tPins(threadsPanelState.TL.threads) : [];
  const n = t?.status === 'open' ? pins.find((g: Loose) => g.ids.includes(t.id))?.n ?? null : null;
  const age = () => { const a = t?.created_at ? thAgo(t.created_at) : ''; return `Shift-clicked ${!a || a === 'now' ? 'now' : `${a} ago`}`; };
  const spot = (icon: Loose, where: Loose, title: Loose, href: Loose) => ({ icon, n, title: title || fallback, meta: [esc(where), n ? `pin ${n}` : '', age()].filter(Boolean).join(' · '), href: viewer() ? null : href });
  const libHref = (id: Loose) => `#lib/${enc(id)}`;
  if (s.kind === 'page') return spot('app-window', tWhere(s), s.quote, t?.id ? `#talk/${enc(t.id)}` : null);
  if (s.kind === 'artifact') return spot('library', s.slug, s.anchor?.text, libHref(`artifact:${s.slug}`));
  if (s.kind === 'preview') return spot('monitor', s.name, '', libHref(`preview:${s.name}`));
  if (s.kind !== 'item') return null;
  const ref = String(s.ref ?? '');
  const kind = ref.split(':')[0], id = ref.slice(kind.length + 1);
  const go = (href: Loose) => (viewer() ? null : href);
  const card = (icon: Loose, title: Loose, meta: Loose, href: Loose) => ({ icon, n: null, title: title || fallback, meta, href: go(href) });
  if (kind === 'goal') {
    const g = ((shell.DATA as Loose)?.ooda?.goals ?? []).find((x: Loose) => x.id === id);
    if (!g) return card('target', fallback, '', `#goal/${enc(id)}`);
    const state = esc(goalStateOf(g, (shell.DATA as Loose).ooda.roadmap, (shell.DATA as Loose).questions || []).label);
    return card('target', g.title || g.id, g.horizon ? `${state} · horizon ${fmtDay(g.horizon)}` : state, `#goal/${enc(id)}`);
  }
  if (kind === 'ticket') {
    const tk = ticketMap().get(id);
    return card('ticket', tk ? `${id} · ${tk.title}` : id, tk ? esc(cap((peeksState.STAGE_WORDS as Loose)[tk.stage] || tk.stage)) : '', `#ticket/${enc(id)}`);
  }
  if (kind === 'question') {
    const q = ((shell.DATA as Loose)?.questions ?? []).find((x: Loose) => x.id === id) ?? dataAnswered(id);
    const a = q?.asked_at ? thAgo(q.asked_at) : '';
    return card('circle-help', q ? qplain(q.question, q.links) : '', q ? esc(!a || a === 'now' ? 'asked now' : `asked ${a} ago`) : '', `#q/${enc(id)}`);
  }
  if (kind === 'artifact') {
    const title = ((shell.DATA as Loose)?.library?.artifacts ?? []).find((a: Loose) => a.slug === id && a.at === 'main')?.title ?? id;
    return card('library', title, 'Library', libHref(`artifact:${id}`));
  }
  if (kind === 'preview') {
    const title = ((shell.DATA as Loose)?.library?.previews ?? []).find((x: Loose) => x.name === id)?.label ?? id;
    return card('monitor', title, 'Library', libHref(`preview:${id}`));
  }
  if (kind === 'suggestion') return card('shield-check', fallback, 'Trust', null);
  if (Object.hasOwn(SJ_PEEK_KINDS, kind)) {
    const home: Loose = viewer() ? null : tlHome(s);
    return card((peeksState.TYPE_META as Loose)[kind === 'question' ? 'q' : kind]?.[0] ?? 'mouse-pointer-click', home?.dataset.title || fallback, esc(tWhere(s)), `#${SJ_PEEK_KINDS[kind]}/${enc(id)}`);
  }
  return card('mouse-pointer-click', fallback, esc(tWhere(s)), null);
}
// The peek a card opens (the feed's chips carry it), none for a page spot's thread link or no link.
export function sjPeek(s: Loose, t: Loose) {
  const h = sjOf(s, t)?.href ?? null;
  return h && !h.startsWith('#talk/') ? h : null;
}
export function sjCard(s: Loose, t: Loose, { note = '', cls = '', step = '', fallback = '' }: Loose = {}) {
  const c = sjOf(s, t, fallback);
  if (!c) return '';
  const meta = [step ? esc(step) : '', c.meta, note ? esc(note) : ''].filter(Boolean).join(' · ');
  // a page or artifact spot on a thread shows its crop (kit-723) in place of the icon, outside the viewer
  const tag = t?.id && (s.kind === 'page' || s.kind === 'artifact') && !viewer() ? 'sj-crop' : 'span';
  const inner = `<${tag} class="sj-ic"${tag === 'sj-crop' ? ` data-t="${esc(t.id)}"` : ''}><i class="icon-${c.icon}" aria-hidden="true"></i>${c.n ? `<span class="sj-n">${c.n}</span>` : ''}</${tag}><span class="sj-tx"><span class="sj-t">${esc(c.title)}</span><span class="sj-m">${meta}</span></span>`;
  return c.href ? `<a class="sj-card ${cls}" href="${esc(c.href)}">${inner}</a>` : `<div class="sj-card ${cls}">${inner}</div>`;
}
// A question's goal is on the page, or it has a ticket: the cards qSubject draws.
export const qHasSubject = (q: Loose) => !!((q.goal && ((shell.DATA as Loose)?.ooda?.goals ?? []).some((x: Loose) => x.id === q.goal)) || q.ticket);
// (qSubject: lib/words-plain.ts)
export function bootSubjectCard(): void {
  expose('sjOf', sjOf);
  // The feed's chips open the subject's peek with the row shut; a modified press or a Shift-click pin goes on to the row.
  window.addEventListener('click', (e: Loose) => { const c = e.target.closest?.('.th-row [data-sj-peek]'); if (!c || viewer() || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || (threadsPanelState.TL as Loose).pin) return; e.preventDefault(); e.stopPropagation(); location.hash = c.dataset.sjPeek; }, true);
}
/* qt-subject end */
