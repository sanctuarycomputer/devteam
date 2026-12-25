// kit-1002: a Library item's side peek (index.html's library-peek block): openLib.
import { LIB_PV_BADGE, libForRefs, libLinkLoc, libPubBadge, libPubWords, libThumb, libWtLink, libraryItems, previewHere, previewState, publicHere, publicState } from '../../lib/library-items';
import { attrRow, drawerFor, notFound, peekKey, showDrawer } from '../peeks';
import { peeksState } from '../peeks/state';
import { esc, props } from '../shell';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { artViewer, pvViewer } from '../viewer';
import { artHref, fileHref, linkify, when } from '../words';
import { libraryState } from './state';
import { thumbsWatch } from './thumbs';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// A Library item's side peek (kit-92): #lib/<id>, the item found by its id among libraryItems. Properties first, on
// props/attrRow and not attrs (whose How it changes reads otherwise for a kind with no record, and which puts what is
// computed under its own head): ID, Kind, Drawn by, For, Where, State, Published, Error, a link's Where, For and Notes,
// Updated, How it changes; then the thumbnail's box at the peek's width (its frame, as on the card) and the summary.
// An id no item has is not found.
export function openLib(id: Loose) {
  drawerFor('lib', id);
  // the server has no peek for an item (its words are all in /api/data): marked missing, so a refresh never asks it
  peeksState.PEEKS.set(peekKey('lib', id), { error: 'not a record', missing: true });
  const lib = (shell.DATA as Loose)?.library ?? {};
  const x = libraryItems(shell.DATA ?? {}, Date.now(), { previewState, artHref, artViewer, pvViewer, fileHref }).find((i: Loose) => i.id === id);
  if (!x) return notFound('lib', id, null, 'No such item in the Library.', { noRecord: true });
  const [, label, icon] = libraryState.LIB_KINDS.find(([k]: Loose) => k === x.kind)!;
  const me = shell.PUBLIC ? publicHere(location, lib) : null;
  // the shown row, a broken one too: a manifest that parsed but failed its checks still names by, for and its time
  const a = x.art, p = x.preview, l = x.link, q = x.review;
  const ps = x.landed && !x.landed.error ? publicState(x.landed, shell.PUBLIC, me) : null;
  // publish details: the card's badge and words (the actions stay on the card)
  const pub = !ps?.rec ? '' : [libPubBadge(ps), ...libPubWords(ps)].filter(Boolean).join(' · ');
  const where = a ? (a.at !== 'main' ? `<span class="badge amber">draft</span> in ${libWtLink(a.at)}${x.landed ? ' · Landed on main' : ''}` : 'Landed on main')
    : l ? (() => { const loc = libLinkLoc(l); return loc ? `<code>${esc(loc)}</code>` : ''; })() : '';
  const forRefs = a ? a.for : l ? l.for : q ? (q.goal ? [`goal:${q.goal}`] : q.ticket ? [`ticket:${q.ticket}`] : []) : [];
  const updated = a?.updated_at ?? (p ? p.at : q ? q.asked_at : null);
  const kindHtml = `<i class="icon-${esc(icon)}" aria-hidden="true"></i> ${esc(label)}${l?.kind ? ` · <span class="badge">${esc(l.kind)}</span>` : ''}`;
  // a link's Where comes before its For, as on its card
  const placed = l ? [attrRow('Where', where, 'Its URL, its remote and path, or its path in this repository.'), attrRow('For', libForRefs(forRefs), 'What it is for.')]
    : [attrRow('For', libForRefs(forRefs), 'What it is for.'), attrRow('Where', where, 'Landed on main, or a draft in a worktree, the newest draft shown.')];
  const rows = [
    attrRow('ID', `<code>${esc(id)}</code>`, 'Its id in the Library: artifact:<slug>, review:<question>, preview:<name> or link:<id>. Copy ID copies exactly this.'),
    attrRow('Kind', kindHtml, 'What sort of item it is.'),
    attrRow('Drawn by', a?.by ? linkify(a.by) : p?.session ? linkify(p.session) : '', 'The session that drew it; open it to see that session.'),
    ...placed,
    attrRow('State', p ? `${(LIB_PV_BADGE as Loose)[x.pstate.state] ?? ''}${x.pstate.since ? ` down since ${esc(when(x.pstate.since))}` : ''}` : '', 'Whether the preview answers now.'),
    attrRow('Published', pub, 'Its public record: where it is public, when it was recorded and from where.'),
    attrRow('Error', x.error ? esc(x.error) : '', 'Why it can\'t be shown.'),
    attrRow('Notes', l?.notes ? esc(l.notes) : '', 'What the link\'s author wrote about it.'),
    attrRow('Updated', updated ? esc(when(updated)) : '', 'When it last changed.'),
    attrRow('How it changes', 'Shift+click it and say so in a thread'),
  ].filter(Boolean);
  // the card's box, its frame within the cap of 12, ahead of the grid's (thumbsFill)
  peeksState.AFTER.push(() => thumbsWatch($('drawer-body')));
  showDrawer(`<h2 id="drawer-title">${esc(x.title)}</h2><section class="attrs">${props(rows)}</section>${libThumb(x, previewHere(location, shell.PREVIEWS))}${x.summary ? `<p class="measure lib-sum">${esc(x.summary)}</p>` : ''}`);
}
