// page-parts@1 (kit-1759): the subject card, filled by kit-1761 (index.html's sjCard and qHasSubject).
//   sjCard(s, t, opts)  unfilled: today's subject line, for a goal on the page or a ticket; else ''
//   qHasSubject(q)      unfilled: false
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['sjCard', 'qHasSubject'];

// what today's line needs of the words view, which its wire.ts gives: a view of its own is never imported here
const wired: { esc: Loose; tlink: Loose; data: () => Loose } = { esc: null, tlink: null, data: () => null };
export function wireSubjectCard(o: { esc: Loose; tlink: Loose; data: () => Loose }) { Object.assign(wired, o); }

export function sjCard(s?: Loose, _t?: Loose, opts?: Loose): string {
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
