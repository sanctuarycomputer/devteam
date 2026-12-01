// kit-1110: the goal card's next move (index.html's next-move-line region): a goal's next_move as one line, as
// index.html has it, with types. It imports only the shell's pure helpers (esc; the .js specifier is the one Node
// resolves in lib-dist), so it has no DOM at import and
// compiles to lib-dist/lib/next-move-line.js, which a test imports on Node.
// `Loose` is `any`: the goal view's next_move has no fixed shape in index.html.
import { esc } from './shell-page.js';
type Loose = any;

/* next-move-line start */
// A goal's next move (next-move@1: the goal view's next_move) as one line: Next, who holds it (You for the
// owner), its words (a link to its ref when the page has a place for it) and how long it has sat; red when
// the kit flagged it (flag), muted when it waits on purpose (quiet). The page shows flag as the kit set it
// and never works one out from the holder or the age. '' for no move.
export const NEXT_MOVE_WHO: Loose = { owner: 'You', supervisor: 'Supervisor', planner: 'Planner', worker: 'Worker', nobody: 'Nobody' };
export const NEXT_MOVE_FLAG: Loose = { owed: 'owed', stalled: 'stalled' };
export const NEXT_MOVE_HREF: Loose = { q: '#q/', m: '#thread/', ticket: '#ticket/', goal: '#goal/', o: '#observation/', t: '#talk/', a: '#act/' };
// where a ref opens: the page's route for its kind, a PR's own https URL, or null (a chore, an unknown kind)
export function nextMoveHref(ref: Loose) {
  if (!ref || typeof ref !== 'object') return null;
  if (ref.kind === 'pr') return /^https:\/\//i.test(String(ref.url ?? '')) ? String(ref.url) : null;
  const base = Object.hasOwn(NEXT_MOVE_HREF, String(ref.kind)) ? NEXT_MOVE_HREF[ref.kind] : null;
  return base && ref.id != null && String(ref.id) !== '' ? `${base}${encodeURIComponent(String(ref.id))}` : null;
}
// how long since an ISO time: "12 min", "5 h" (under two days), "3 days"; '' when it doesn't parse
export function nextMoveAge(since: Loose, now = Date.now()) {
  const t = Date.parse(String(since ?? ''));
  if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.floor((now - t) / 60000));
  return m < 60 ? `${m} min` : m < 2 * 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
}
export function nextMoveLine(mv: Loose, now = Date.now()) {
  if (!mv || typeof mv !== 'object') return '';
  const flag = mv.flag == null ? null : String(mv.flag), quiet = mv.quiet == null ? null : String(mv.quiet);
  const holder = String(mv.holder ?? '');
  const who = Object.hasOwn(NEXT_MOVE_WHO, holder) ? NEXT_MOVE_WHO[holder] : holder.replace(/^./, (c: string) => c.toUpperCase());
  const href = nextMoveHref(mv.ref);
  // a PR opens in a new tab: its attributes as one quoted piece, the form the opener check reads (as libGo)
  const tab = mv.ref?.kind === 'pr' ? ' target="_blank" rel="noopener noreferrer"' : '';
  const words = href ? `<a class="linkish" href="${esc(href)}"${tab}>${esc(mv.words)}</a>` : esc(mv.words);
  const age = nextMoveAge(mv.since, now);
  const was = flag && Object.hasOwn(NEXT_MOVE_FLAG, flag) ? `${NEXT_MOVE_FLAG[flag]} for ` : '';
  return `<span class="next-move${flag ? ' flag' : quiet ? ' quiet' : ''}" data-flag="${esc(flag ?? '')}" data-quiet="${esc(quiet ?? '')}"><span class="k">Next</span> <span class="who">${esc(who)}</span> <span class="w">${words}</span>${age ? ` <span class="age">${esc(was + age)}</span>` : ''}</span>`;
}
/* next-move-line end */
