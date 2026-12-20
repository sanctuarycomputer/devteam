// kit-1002: the Library page (index.html's library lines after the peek-artifacts block, up to library-thumbs):
// renderLibrary, which draws #lib-top and the grid card by card.
import { LIB_PV_BADGE, canPublish, libArchBadge, libForRefs, libGo, libLinkLoc, libPubBadge, libPubWords, libThumb, libWtLink, libraryItems, libraryKeep, previewHere, previewState, previewUrl, publicHere, publicLinks, publicState } from '../../lib/library-items';
import { flash, unflash } from '../../shared/flash/flash';
import { filtersNow } from '../board';
import { peekFor } from '../peeks';
import { empty, esc, subj } from '../shell';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { artViewer, pvViewer } from '../viewer';
import { artHref, fileHref, linkify, menuOf, when } from '../words';
import { artRemotePing } from './boot';
import { libraryState } from './state';
import { thumbsWatch } from './thumbs';
import { avBarPoll } from './versions';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// renderLibrary's Edit listener is on the grid (index.html's renderLibrary.canvasWired)
let canvasWired = false;
// The Library (kit-92): one .cards grid of libraryItems kept by the page's Kind and Goal filters, in kind order;
// above it, only when there is something to say, #lib-top: where publishing happens, or one confirm for every
// published artifact not live on this box, the notice for a box whose gateway doesn't serve previews, and,
// when the last fetch of origin failed, that drafts from other machines may be out of date (kit-750).
export function renderLibrary(lib: Loose) {
  // A canvas (kit-665), known from any row of its slug (a canvas edited in another worktree gives a draft row
  // without canvas): its title, thumbnail and new tab open the canvas page, on its branch while a canvas draft
  // row is open for editing, else at main (a canvas marked landed too); Edit, for a person who isn't View, while
  // no canvas draft row is there. Edit posts /api/canvas/edit and opens the page; a refusal's words go on the card.
  const canvasRows = lib?.artifacts ?? [];
  const canvasItem = (x: Loose) => {
    if (!x.art || x.error) return x;
    const slug = x.art.slug;
    const of = canvasRows.filter((a: Loose) => a.slug === slug);
    if (!of.some((a: Loose) => a.canvas === true)) return x;
    // a canvas draft row is its own worktree's (canvas_open said): a copy of it in another worktree or branch is
    // none, and leaves Edit offered (ci-1 F1)
    const drafts = of.filter((a: Loose) => a.at !== 'main' && a.canvas === true && typeof a.canvas_open === 'boolean');
    const go = `/view/canvas/${encodeURIComponent(slug)}${drafts.some((a: Loose) => a.canvas_open === true) ? '' : '?at=main'}`;
    return { ...x, href: go, tab: go, canvasEdit: !drafts.length && (shell.DATA as Loose)?.viewer?.level !== 'view' };
  };
  if (!canvasWired) {
    canvasWired = true;
    const FAILED = "This canvas couldn't be opened for editing.";
    $('lib-grid')!.addEventListener('click', async (e) => {
      const b: Loose = e.target instanceof Element ? e.target.closest('[data-canvas-edit]') : null;
      if (!b || b.disabled) return;
      const slug = b.dataset.canvasEdit;
      const card = b.closest('.lib-card');
      card?.querySelector('.lib-canvas-said')?.remove();
      b.disabled = true;
      let ok = false, words: Loose = null;
      try {
        const res = await fetch(`/api/canvas/edit?slug=${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        const j = await res.json().catch(() => null);
        ok = res.status === 200 && j?.ok === true;
        words = typeof j?.words === 'string' && j.words ? j.words : null;
      } catch { ok = false; }
      if (ok) return void location.assign(`/view/canvas/${encodeURIComponent(slug)}`);
      b.disabled = false;
      const line = document.createElement('div');
      line.className = 'small err lib-canvas-said';
      line.textContent = words ?? FAILED;
      (card?.querySelector('.lib-body') ?? card)?.append(line);
    });
  }
  const items = libraryItems({ ...(shell.DATA ?? {}), library: lib }, Date.now(), { previewState, artHref, artViewer, pvViewer, fileHref }).map(canvasItem);
  // one per artifact and preview card the grid shows with no filter: an archived one isn't counted
  $('n-library')!.textContent = (items.filter((x: Loose) => (x.art || x.preview) && !x.archived).length || '' as Loose);
  // a broken artifact is an error flash (kit-733, flash@1), keyed library:<slug>, Open its Library peek: flashed
  // when its error changes, cleared once the row is fine or gone; its card keeps the broken badge
  const bad: Map<string, Loose> = ((renderLibrary as Loose).bad ??= new Map());
  const nowBad: Map<string, Loose> = new Map(items.filter((x: Loose) => x.error && x.art && !x.archived).map((x: Loose) => [x.art.slug, x]));
  for (const s of [...bad.keys()]) if (!nowBad.has(s)) { bad.delete(s); unflash(`library:${s}`); }
  for (const [s, x] of nowBad) {
    if (bad.get(s) === x.error) continue;
    bad.set(s, x.error);
    flash({ key: `library:${s}`, tone: 'error', clears: 'fix', text: `${s} is broken:`, detail: String(x.error), action: { label: 'Open', run: () => { location.hash = peekFor('lib', x.id); } } });
  }
  const pvHere = previewHere(location, shell.PREVIEWS);
  const onBoxWithout = !shell.PREVIEWS && /^\d{1,5}\.[a-z]/i.test(location.host);
  const me = shell.PUBLIC ? publicHere(location, lib) : null;
  const L: Loose = me ? publicLinks(me) : null;
  // the gateway's pages open in a new tab this page can't later redirect
  const tab = (href: Loose, label: Loose) => `<a class="ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const landed = (lib?.artifacts ?? []).filter((a: Loose) => a.at === 'main' && !a.error);
  const notLive = canPublish(me) ? landed.filter((a: Loose) => publicState(a, shell.PUBLIC, me).state === 'not-live') : [];
  const drifted = notLive.filter((a: Loose) => publicState(a, shell.PUBLIC, me).drift).length;
  // Restore all in both cases (R4): what goes up is main's version, and the sentence says so
  const pubHead = !landed.length ? ''
    : !shell.PUBLIC ? ''
    : !me?.project ? '<p class="small muted lib-pub">To publish from here, set <code>project</code> in settings.md: it is part of every public link.</p>'
    : notLive.length ? `<p class="small lib-pub">${notLive.length} published artifact${notLive.length === 1 ? ' is' : 's are'} not live on this box.${drifted ? ` ${drifted} changed on main since: what goes up is main's version, not the one recorded.` : ''} ${tab(L.publish(notLive.slice(0, 50).map((a: Loose) => a.slug)), 'Restore all')}</p>` : '';
  const pvNote = onBoxWithout && (lib?.previews ?? []).length ? '<p class="small muted lib-pub">This box\'s gateway doesn\'t serve previews yet; Open goes to the server on this machine.</p>' : '';
  // drafts from other machines (kit-750): the last fetch of origin failed; git's own words only in the title
  if (shell.PAGE_NOW === 'library') artRemotePing.now();
  const rs = artRemotePing.status();
  const staleNote = rs?.stale ? `<p class="small lib-pub" title="${esc(rs.error ?? '')}">Drafts from other machines may be out of date: this machine couldn't reach ${rs.host ? esc(rs.host) : "the project's remote"}${rs.fetched_at ? ` (last tried ${esc(when(rs.fetched_at))})` : ''}${rs.next_at ? `; it tries again ${esc(when(rs.next_at))}` : ''}.</p>` : '';
  const top = $('lib-top');
  const topHtml = staleNote + pubHead + pvNote;
  if (top!.dataset.drawn !== topHtml) { top!.innerHTML = topHtml; top!.dataset.drawn = topHtml; top!.hidden = !topHtml; }
  const KIND = Object.fromEntries(libraryState.LIB_KINDS.map(([k, label, icon]: Loose) => [k, { label, icon }]));
  // the worktree truncated in the head
  const wtOf = (at: Loose) => `<span class="lib-wt small muted">in ${libWtLink(at)}</span>`;
  const forOf = (refs: Loose) => (refs?.length ? `<span class="lib-for">for ${libForRefs(refs)}</span>` : '');
  // a card: its head built in place (cardHead would put the trailing items in its grow span: kind icon, title,
  // badges, a preview's Copy link, ↗, ⋯), the thumbnail's box (libThumb), the body (summary, details, meta)
  const libraryCard = (x: Loose) => {
    const k = KIND[x.kind];
    const title = `<a class="lib-title"${libGo(x)}>${esc(x.title)}</a>`;
    // the landed row gives the publish state, the shown row (the newest draft, else the landed) the rest
    const ps = x.landed && !x.landed.error ? publicState(x.landed, shell.PUBLIC, me) : null;
    const badges = [
      x.art && x.art.at !== 'main' ? `<span class="badge amber">draft</span>${x.art.remote ? `<span class="lib-wt small muted">from another machine · <code>${esc(x.art.branch)}</code></span>` : wtOf(x.art.at)}` : '',
      libPubBadge(ps),
      x.pstate ? (LIB_PV_BADGE as Loose)[x.pstate.state] : '',
      x.error ? '<span class="badge high">broken</span>' : '',
      libArchBadge(x),
    ].join('');
    const copy = x.pstate?.actions.includes('copy') ? `<button class="ghost" data-copy="${esc(previewUrl(pvHere, x.preview))}">Copy link</button>` : '';
    const open = x.kind !== 'review' && x.tab ? `<a class="lib-tab av-open" href="${esc(x.tab)}" target="_blank" rel="noopener noreferrer" title="Open it in a tab of its own" aria-label="Open in a new tab"><i class="icon-external-link" aria-hidden="true"></i></a>` : '';
    // ⋯'s publish group (kit-751), only on a card with a good landed row: the actions publicState gives it, each
    // publish link the gateway's own confirm page in a new tab (the owner confirms there; nothing here publishes),
    // Copy public link and Forget as before; off the gateway, or with no project, a disabled Make public that says why;
    // over a newer draft, a note that they act on main's version (R3)
    const pubMenu = (() => {
      if (!(x.art && x.landed && !x.landed.error)) return '';
      const slug = x.landed.slug;
      const off = (why: Loose) => `<button class="ghost" disabled>Make public</button><span class="small muted">${why}</span>`;
      const items = !me ? off("Publishing happens on the cloud box: open this dashboard at the box's address to publish.")
        : x.landed.private && !ps!.actions.length ? off('Private: never published, and only the owner clears that.')
        : !me.project && ps!.state === 'none' ? off('Set project in settings.md to publish from here.')
        : (ps?.actions ?? []).map((a: Loose) => (({
          publish: () => tab(L.publish([slug]), 'Make public'),
          update: () => tab(L.publish([slug]), 'Update'),
          copy: () => `<button class="ghost" data-copy="${esc(L.page(slug))}">Copy public link</button>`,
          unpublish: () => tab(L.unpublish(slug), 'Unpublish'),
          restore: () => tab(L.publish([slug]), 'Make public'),
          review: () => tab(L.publish([slug]), 'Make public'),
          forget: () => `<button class="ghost" data-forget="${esc(slug)}">Forget</button>`,
        } as Loose))[a]?.() ?? '').join('');
      const note = items && x.art.at !== 'main' ? '<span class="small muted lib-menu-note">Acts on main\'s version, not the draft shown.</span>' : '';
      return items ? `<div class="lib-menu-pub">${items}${note}</div>` : '';
    })();
    const said = x.art ? subj('artifact', x.art.slug, x.art.title || x.art.slug) : x.preview ? subj('preview', x.preview.name, x.title) : '';
    // publish details (libPubWords) and the span a refused Forget writes to; Make public (a restore) is in ⋯ (kit-751)
    const pub = !ps?.rec ? '' : `<div class="lib-pub small">${libPubWords(ps).filter(Boolean).join(' · ')}<span class="err" id="e-pub-${esc(x.landed.slug)}"></span></div>`;
    const p = x.preview;
    const details = x.error ? ''
      : p ? `<div class="lib-meta small muted">${[`<code>${esc(p.name)}</code>`, esc(p.project), linkify(p.session), p.at ? `offered ${esc(when(p.at))}` : '', x.pstate.since ? `down since ${esc(when(x.pstate.since))}` : ''].filter(Boolean).join(' · ')}</div>`
      : x.link ? (() => { const l = x.link, loc = libLinkLoc(l);
        return `<div class="lib-meta small muted"><span class="badge">${esc(l.kind)}</span><code>${esc(l.id)}</code>${loc ? ` · <span class="loc">${esc(loc)}</span>` : ''}${l.for?.length ? ` · ${forOf(l.for)}` : ''}</div>`; })()
      : '';
    // an artifact's meta: the session that drew it (a link that opens it), what it is for, when
    const a = x.art && !x.error ? x.art : null;
    const meta = !a ? '' : [a.by ? `<span class="lib-by">drawn by ${linkify(a.by)}</span>` : '', forOf(a.for), a.updated_at ? esc(when(a.updated_at)) : ''].filter(Boolean).join(' · ');
    // a worktree draft here that hides the same slug pushed from another machine (kit-750: local wins)
    const alsoRemote = x.art?.remote_branches?.length ? `<div class="lib-meta small muted">Also pushed from another machine on ${x.art.remote_branches.map((b: Loose) => `<code>${esc(b)}</code>`).join(', ')}; this machine's worktree is shown.</div>` : '';
    return `<div class="card lib-card" data-lib-id="${esc(x.id)}" data-kind="${esc(x.kind)}"${p ? ` data-preview="${esc(p.name)}"` : ''}${said}>`
      + `<div class="card-head"><i class="icon-${k.icon}" aria-hidden="true"></i>${title}${badges}${copy}${x.canvasEdit ? `<button class="ghost" data-canvas-edit="${esc(x.art.slug)}">Edit</button>` : ''}${open}${menuOf(x.id, [], `lib/${x.id}`, pubMenu)}</div>`
      + libThumb(x, pvHere)
      + `<div class="lib-body">${x.summary ? `<div class="lib-sum">${esc(x.summary)}</div>` : ''}${pub}${details}${meta ? `<div class="lib-meta small muted">${meta}</div>` : ''}${alsoRemote}</div></div>`;
  };
  const f = filtersNow('library');
  const cards = items.filter((x: Loose) => libraryKeep(x, f)).map((x: Loose) => [x.id, libraryCard(x)]);
  const grid = $('lib-grid');
  const html = cards.map(([, h]: Loose) => h).join('');
  // written only when it changes; then patched card by card, so an unchanged card keeps its node (its live frame,
  // its open ⋯) and a changed one is replaced, its ⋯ opened again if it was open
  if ((grid as Loose)!._libHtml === html && grid!.childElementCount) return void avBarPoll();
  (grid as Loose)!._libHtml = html;
  if (!cards.length) grid!.innerHTML = empty('None');
  else {
    const was = new Map([...grid!.querySelectorAll(':scope > .lib-card')].map((el: Loose) => [el.dataset.libId, el]));
    for (const el of [...grid!.children]) if (!el.classList.contains('lib-card')) el.remove();
    const want = new Set(cards.map(([id]: Loose) => id));
    for (const [id, el] of was) if (!want.has(id)) el.remove();
    const t = document.createElement('template');
    let at = grid!.firstElementChild;
    for (const [id, h] of cards) {
      let el = was.get(id);
      if (!el || el._libHtml !== h) {
        t.innerHTML = h;
        const fresh = t.content.firstElementChild;
        (fresh as Loose)!._libHtml = h;
        if (el?.querySelector('.card-head details.menu')?.open) (fresh!.querySelector('.card-head details.menu') as Loose)!.open = true;
        if (el) { if (at === el) at = fresh; el.replaceWith(fresh); }
        el = fresh;
      }
      // in order: moveBefore keeps a moved frame alive where the browser has it (Chrome 133+)
      if (el !== at) {
        if (el.isConnected && typeof grid!.moveBefore === 'function') grid!.moveBefore(el, at); else grid!.insertBefore(el, at);
      }
      at = el.nextElementSibling;
    }
  }
  // new boxes watched; a box the patch removed frees its slot
  thumbsWatch(grid);
  avBarPoll();
}
