// kit-1772: the Board's Chore work column and a chore's drawer (index.html's chore-work region), its lines as the page
// has them, with types and exports; index.html's DATA is shell.DATA.
import { NEXT_MOVE_WHO, nextMoveAge, nextMoveLine } from '../../lib/next-move-line';
import { empty, esc } from '../../lib/shell-page';
import { drawerFor, showDrawer } from '../peeks';
import { shell } from '../shell/state';
// `Loose` is `any`: a move of /api/data's next_moves has no fixed shape in index.html.
type Loose = any;

/* chore-work start */
// The Board's Chore work column and a chore's drawer (kit-294; the mock next-moves-mock's Board tab). A chore is a
// move of next-move@1 (/api/data next_moves) whose subject is chore:<slug> and which carries its chore facts
// (branch, ahead, pr, for). The page draws the move as the kit served it: the flag is the kit's, never worked out.
export const choreMovesOf = (moves: Loose) => (Array.isArray(moves) ? moves : []).filter((m: Loose) => m && typeof m === 'object' && /^chore:./.test(String(m.subject ?? '')) && m.chore && typeof m.chore === 'object');
export const choreSlug = (mv: Loose) => String(mv.subject).slice(6);
export const choreBranch = (mv: Loose) => String(mv.chore.branch ?? `chore-${choreSlug(mv)}`);
// its PR: a link to the PR's own https URL (in a new tab), its number alone when the URL isn't https, or none
export function chorePr(mv: Loose, none: Loose) {
  const pr = mv.chore.pr;
  if (!pr || typeof pr !== 'object') return esc(none);
  const n = `PR #${esc(pr.number ?? '')}`;
  return /^https:\/\//i.test(String(pr.url ?? '')) ? `<a class="linkish" href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">${n}</a>` : n;
}
export function choreCardHtml(mv: Loose, now = Date.now()) {
  const slug = choreSlug(mv), br = choreBranch(mv);
  return `
      <div class="tcard chcard" data-chore="${esc(slug)}" role="button" tabindex="0" data-open="chore/${esc(encodeURIComponent(slug))}" aria-label="Open ${esc(br)}">
        <div class="tc-head"><b>${esc(br)}</b><span class="chpr">${chorePr(mv, 'no PR')}</span></div>
        <div class="t">${esc(mv.title ?? '')}</div>
        ${nextMoveLine(mv, now)}
      </div>`;
}
// the column after the ticket columns: one card per chore move, in the kit's order, its count in its head
export function choreColumnHtml(moves: Loose, now = Date.now()) {
  const ms = choreMovesOf(moves);
  return `<div class="col chores${ms.length ? '' : ' none'}"><h3><span>Chore work</span><span>${ms.length}</span></h3>${ms.map((m: Loose) => choreCardHtml(m, now)).join('')}</div>`;
}
// why a flagged move is red, from its flag alone (and, for stalled, whether it has a PR); '' when it isn't red
export function choreWhy(mv: Loose) {
  const f = mv.flag == null ? null : String(mv.flag);
  if (!f || f === 'waiting') return '';
  if (f === 'owed') return 'The supervisor holds this move and has let it sit past the time it is owed in.';
  if (f === 'stalled') return mv.chore.pr && typeof mv.chore.pr === 'object' ? 'The same move has sat unchanged for over a day.' : 'Its branch has commits that aren’t on main, and no PR has been open for it for over a day.';
  return 'The kit flagged this move.';
}
export function choreDrawerHtml(mv: Loose, now = Date.now()) {
  const holder = String(mv.holder ?? '');
  const who = Object.hasOwn(NEXT_MOVE_WHO, holder) ? NEXT_MOVE_WHO[holder] : holder.replace(/^./, (c: string) => c.toUpperCase());
  const ahead = Number(mv.chore.ahead), age = nextMoveAge(mv.since, now), why = choreWhy(mv);
  const row = (k: Loose, v: Loose) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '');
  return `<h2 id="drawer-title">${esc(choreBranch(mv))}</h2>
    <p>${esc(mv.title ?? '')}</p>
    <p class="goal-next">${nextMoveLine(mv, now)}</p>
    <dl class="chore-facts">${row('Ahead of main', Number.isFinite(ahead) ? `${ahead} commit${ahead === 1 ? '' : 's'}` : '')}${row('PR', chorePr(mv, 'none open'))}${row('Held by', esc(who))}${row('Since', age ? `${esc(age)} ago` : '')}${row('Why it’s red', esc(why))}</dl>`;
}
// #chore/<slug> (over the Board): the open chore's drawer, drawn again on each read; a chore with no move now
// (merged, dropped, or a slug of none) reads None
export function openChore(slug: Loose) {
  drawerFor('chore', slug);
  const mv = choreMovesOf((shell.DATA as Loose)?.next_moves).find((m: Loose) => choreSlug(m) === slug);
  showDrawer(mv ? choreDrawerHtml(mv) : `<h2 id="drawer-title">${esc(`chore-${slug}`)}</h2>${empty('None')}`);
}
/* chore-work end */
