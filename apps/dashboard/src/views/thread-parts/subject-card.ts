// page-parts@1 (kit-1759): the subject card, filled by kit-1761 (index.html's sjCard and qHasSubject).
//   sjCard(s, t, opts)  unfilled: today's subject line, for a goal on the page or a ticket; else ''. For a thread's head
//                       (opts.fallback, tlCtx's): the folded head the card drew before the thread seam (kit-1758)
//   qHasSubject(q)      unfilled: false
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['sjCard', 'qHasSubject'];

// what today's line needs of the words view, which its wire.ts gives: a view of its own is never imported here
const wired: { esc: Loose; tlink: Loose; data: () => Loose } = { esc: null, tlink: null, data: () => null };
export function wireSubjectCard(o: { esc: Loose; tlink: Loose; data: () => Loose }) { Object.assign(wired, o); }

// and today's thread head, of the threads' (views/thread/wire.ts)
const head: { esc: Loose; words: Loose; tWhere: Loose } = { esc: null, words: null, tWhere: null };
// kept exported once filled: views/thread/wire.ts calls it
export function wireSubjectHead(o: { esc: Loose; words: Loose; tWhere: Loose }) { Object.assign(head, o); }
function threadHead(s: Loose, title: Loose, note: Loose): string {
  const { esc, words, tWhere } = head;
  const icon = s.kind === 'item' ? 'mouse-pointer-click' : 'map-pin';
  const rows = Object.entries(s).filter(([k]: Loose) => k !== 'kind').map(([k, v]: Loose) => `<span>${esc(words(k))}</span><code>${esc(typeof v === 'string' ? v : JSON.stringify(v))}</code>`).join('');
  return `<details class="tl-ctx"><summary><i class="icon-${icon}" aria-hidden="true"></i><b>${esc(title)}</b><span class="muted small">${esc(tWhere(s))}${note ? ` · ${esc(note)}` : ''}</span></summary>${rows ? `<div class="kv">${rows}</div>` : ''}</details>`;
}

export function sjCard(s?: Loose, _t?: Loose, opts?: Loose): string {
  if (s && opts && Object.hasOwn(opts, 'fallback') && head.esc) return threadHead(s, opts.fallback, opts.note);
  const ref = typeof s?.ref === 'string' ? s.ref : '';
  if (!wired.esc) return '';
  let line = '';
  if (ref.startsWith('goal:')) {
    const g = (wired.data()?.ooda?.goals || []).find((x: Loose) => x.id === ref.slice('goal:'.length));
    if (g) line = `<a class="linkish" href="#goal/${encodeURIComponent(g.id)}">${wired.esc(g.title || g.id)}</a>`;
  } else if (ref.startsWith('ticket:')) line = wired.tlink(ref.slice('ticket:'.length));
  return line ? `<div class="meta${opts?.cls ? ` ${opts.cls}` : ''}">${line}</div>` : '';
}

export function qHasSubject(_q?: Loose): boolean { return false; }

// thread-parts@1 (kit-1758): filled by kit-1761 too. THREAD_UNFILLED lists them as UNFILLED does above.
//   sjPeek(s, t)       unfilled: null   the peek a feed row's subject opens
//   bootSubjectCard()  unfilled: nothing; the listeners, run once by thread's client
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
export const THREAD_UNFILLED: readonly string[] = ['sjPeek', 'bootSubjectCard'];

export function sjPeek(_s?: Loose, _t?: Loose): Loose { return null; }
export function bootSubjectCard(): void {}
