// kit-1002: the viewer bar's versions and actions (index.html's library-versions block). Its three statements that run
// at load are in boot.ts.
import { previewState, publicHere, publicLinks, publicState } from '../../lib/library-items';
import { flash, unflash } from '../../shared/flash/flash';
import { esc } from '../shell';
import { $ } from '../shell/page';
import { shell, viewer } from '../shell/state';
import { avHeader, showArtifact } from '../viewer';
import { viewerState } from '../viewer/state';
import { libraryState } from './state';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// The viewer bar's versions and actions (kit-92): the version pill (#av-ver, its label #av-where) and its list (#av-vers,
// kit-172's /api/artifact-versions, read once per open), the Public tile (#av-pub), a preview's Start and Stop (#av-run).
// A version picked from the list is AV.picked ({ at, label, earlier }); one earlier than main's is read-only: no Reload,
// no tile, and the note says so. Read-only is the picked state, never keyed on tree: (a tree a link opens is "the
// published version", and its threads work as ever).
export const avDay = (t: Loose) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); };
// a version's words, as the pill and the list say them
export function avVersionLabel(v: Loose) {
  if (v.kind === 'draft') return `Draft · live in ${v.worktree ?? v.at}${v.time ? ` · ${avDay(v.time)}` : ''}`;
  if (v.kind === 'landed') return `Landed on main${v.time ? ` · ${avDay(v.time)}` : ''}`;
  return [avDay(v.time), String(v.commit ?? '').slice(0, 7)].filter(Boolean).join(' · ');
}
// where a version is shown: its draft's worktree, main, or its tree
export const avVersionAt = (v: Loose) => (v.kind === 'draft' ? v.worktree ?? v.at : v.kind === 'landed' ? 'main' : v.at);
// the versions of the artifact on the stage, read once per open (a pick keeps them): { versions }, or null when the read
// failed; AV.known keeps the list once read, for the pill's "Landed on main · <date>"
export function avVersions(slug: Loose) {
  if (!viewerState.AV || viewerState.AV.slug !== slug) return Promise.resolve(null);
  if (!viewerState.AV.vers) {
    const pr = (async () => {
      try { const r = await fetch(`/api/artifact-versions?${new URLSearchParams({ slug })}`); const d = r.ok ? await r.json() : null; return Array.isArray(d?.versions) ? d : null; } catch { return null; }
    })();
    viewerState.AV.vers = pr;
    pr.then((d: Loose) => { if (viewerState.AV?.vers === pr) viewerState.AV.known = d?.versions ?? null; });
  }
  return viewerState.AV.vers;
}
// the kind's icon and badge: an artifact's (R1: anything but diagram or docs reads as Mock), or a preview's; null when
// it isn't known (a viewer tab has no Library row): the Library's icon and no badge, never a guess
export function avKindDraw(kind: Loose) {
  const k = kind === null ? null : libraryState.LIB_KINDS.find(([v]: Loose) => v === kind && ['mock', 'diagram', 'docs', 'preview'].includes(v)) ?? libraryState.LIB_KINDS[0];
  document.querySelector('.av-bar > i.av-kind')!.className = `av-kind icon-${k ? k[2] : 'library'}`;
  $('av-kind')!.textContent = k ? k[1] : '';
  $('av-kind')!.hidden = !k;
}
// the pill on an artifact: the version shown in full, amber on a draft; pressable in the dashboard only (a viewer tab
// has no Library to show a pick against)
export function avVerDraw() {
  const b = $('av-ver'), at = String(viewerState.AV.at), p = viewerState.AV.picked, tree = at.startsWith('tree:');
  const landed = viewerState.AV.known?.find((v: Loose) => v.kind === 'landed');
  $('av-where')!.textContent = p?.earlier ? p.label : at === 'main' ? (landed ? avVersionLabel(landed) : 'Landed on main') : tree ? 'the published version' : `Draft · live in ${at}`;
  b!.classList.toggle('amber', !p?.earlier && at !== 'main' && !tree);
  b!.classList.toggle('plain', !!viewer());
  (b as Loose)!.disabled = !!viewer();
}
// a pop (the version list, the tile's menu, ⋯'s menu) opened or closed, its pill saying so
export function avPop(el: Loose, open: Loose) {
  el.hidden = !open;
  $(({ 'av-vers': 'av-ver', 'av-pub-menu': 'av-pub', 'av-more-menu': 'av-more' } as Loose)[el.id])?.setAttribute('aria-expanded', String(open));
}
export function avPopsClose() { for (const id of ['av-vers', 'av-pub-menu', 'av-more-menu']) { const el = $(id); if (el && !el.hidden) avPop(el, false); } }
// the list: loading, then the versions in kit-172's order (drafts, landed, earlier), the shown one selected
export async function avVersOpen() {
  const list = $('av-vers'), slug = viewerState.AV?.slug;
  if (!slug) return;
  list!.innerHTML = '<p class="av-pop-msg">Loading…</p>';
  avPop(list, true);
  const d = await avVersions(slug);
  if (viewerState.AV?.slug !== slug) return;
  // not read (kit-739): the list closes and an error flash above the viewer says so. Its Retry reads them again (the
  // failed read is kept on AV.vers, so it is let go first) and opens the list after the press, which, outside the
  // list, would otherwise close it at once; a read that works clears the flash
  if (!d) {
    avPop(list, false);
    flash({ key: `versions:${slug}`, tone: 'error', clears: 'fix', at: 'viewer', text: 'Versions could not be read', action: { label: 'Retry', run: () => {
      // the viewer that listed them is closed or shows another artifact: there is no list to read for, so the message goes
      if (viewerState.AV?.slug !== slug) return void unflash(`versions:${slug}`);
      viewerState.AV.vers = null;
      return new Promise((r: Loose) => setTimeout(() => r(avVersOpen())));
    } } });
    return;
  }
  unflash(`versions:${slug}`);
  if (list!.hidden) return;
  list!.innerHTML = d.versions.map((v: Loose) => { const at = avVersionAt(v); return `<button type="button" role="option" data-at="${esc(at)}" data-earlier="${v.kind === 'earlier' ? '1' : ''}" aria-selected="${at === viewerState.AV.at}">${esc(avVersionLabel(v))}</button>`; }).join('');
  avVerDraw();
}
// a version picked: shown on the stage (showArtifact), its fingerprints from the Library's rows where it has one
export function avPick(o: Loose) {
  const slug = viewerState.AV.slug, at = o.dataset.at, earlier = o.dataset.earlier === '1';
  avPop($('av-vers'), false);
  if (at === viewerState.AV.at) return;
  const arts = (shell.DATA as Loose)?.library?.artifacts ?? [];
  const fp = earlier ? null : arts.find((x: Loose) => x.slug === slug && x.at === at)?.fp ?? null;
  showArtifact(slug, at, { fp, mainFp: arts.find((x: Loose) => x.slug === slug && x.at === 'main')?.fp ?? null, picked: { at, label: o.textContent, earlier } });
}
// A viewer tab reads no /api/data: its Library, for the Public tile and ⋯'s Make public, is what /api/view says of
// the artifact (its landed tree, the log's publish record, this project and checkout: viewerPublicFrom); null until
// the first answer. PUBLIC there is the gateway's x-devteam-public on that answer.
let AV_LIB: Loose = null;
// /api/view's answer r (its parsed body j) for the viewer tab's artifact: AV_LIB and PUBLIC from it, the tile and ⋯
// drawn again
export function viewerPublicFrom(r: Loose, j: Loose) {
  const v = viewer();
  if (!v || v.kind !== 'artifact' || !r?.ok || !j || j.slug !== v.name) return;
  shell.PUBLIC = null;
  try { if (r.headers.get('x-devteam-public')) shell.PUBLIC = JSON.parse(r.headers.get('x-devteam-public')); } catch {}
  const row = typeof j.main_tree === 'string' ? [{ slug: j.slug, at: 'main', tree: j.main_tree, published: j.published ?? null, private: j.at === 'main' && j.private === true, error: j.at === 'main' ? j.error ?? null : null }] : [];
  // unread: the server couldn't read the record (it says why), so ⋯ says it can't tell rather than a wrong reason
  AV_LIB = { public: j.public ?? null, artifacts: row, unread: typeof j.publish_error === 'string' ? j.publish_error : null };
  avPubDraw();
}
// the Library the bar reads: the dashboard's data, or a viewer tab's own (AV_LIB)
const avLib = () => (viewer() ? AV_LIB : (shell.DATA as Loose)?.library);
// The Public tile (an artifact, its landed version shown, in the dashboard or a viewer tab): publicState's word and
// the gateway's page for it, in a new tab (its owner-only confirm page); with an update, a menu of Update and Unpublish
// (so Unpublish stays reachable). Off a box or with no project: the recorded state, disabled, saying why. '' where it
// is hidden. ⋯ has the same links in words (avMoreItems).
export function avPublicTile() {
  if (!viewerState.AV?.slug || viewerState.AV.at !== 'main' || viewerState.AV.picked?.earlier) return '';
  const lib = avLib();
  if (lib?.unread) return '';
  const a = (lib?.artifacts ?? []).find((x: Loose) => x.slug === viewerState.AV.slug && x.at === 'main' && !x.error);
  if (!a) return '';
  const me = shell.PUBLIC ? publicHere(location, lib) : null;
  const ps = publicState(a, shell.PUBLIC, me);
  const globe = '<i class="icon-globe" aria-hidden="true"></i>';
  if (a.private && ps.state !== 'public') return ps.actions.includes('forget') ? `<button type="button" class="ghost av-pill" data-forget="${esc(a.slug)}" title="Private: never published. The log still records an old publish of it: Forget clears that record.">${globe}Private · Forget</button>` : `<button type="button" class="ghost av-pill" id="av-pub" disabled title="Private: never published, and only the owner clears that.">${globe}Private</button>`;
  if (!me?.project) {
    const why = !shell.PUBLIC ? 'Publishing happens on the cloud box: there, the Library can make a landed artifact readable by anyone.' : 'To publish from here, set project in settings.md: it is part of every public link.';
    return `<button type="button" class="ghost av-pill" id="av-pub" disabled title="${esc(why)}">${globe}${ps.rec ? 'Public' : 'Not public'}</button>`;
  }
  const L = publicLinks(me), slug = a.slug;
  const go = (href: Loose, words: Loose) => `<a role="menuitem" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${words}</a>`;
  if (ps.state === 'public' && ps.actions.includes('update')) {
    return `<button type="button" class="ghost av-pill amber" id="av-pub" aria-haspopup="menu" aria-expanded="false" title="Main has changed since it was published">${globe}Public · update available</button>`
      + `<div id="av-pub-menu" class="av-pop" role="menu" hidden>${go(L.publish([slug]), 'Update to main\'s version')}${go(L.unpublish(slug), 'Unpublish')}</div>`;
  }
  const tile = (cls: Loose, href: Loose, words: Loose, title: Loose) => `<a class="av-pill${cls}" id="av-pub" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}">${globe}${words}</a>`;
  if (ps.state === 'public') return tile(' good', L.unpublish(slug), 'Public', 'Public: click to unpublish (the gateway asks you to confirm)');
  if (ps.state === 'not-live') return tile(' amber', L.publish([slug]), 'Not public', 'Published, but not live on this box: click to publish main\'s version again');
  return tile('', L.publish([slug]), 'Not public', 'Click to publish (the gateway shows what goes public and asks you to confirm)');
}
// drawn only when it changes, so a poll leaves an open menu alone; ⋯ with it
export function avPubDraw() {
  avMoreDraw();
  const w = document.querySelector('.av-pub-wrap'), h = avPublicTile();
  if ((w as Loose)!._html === h) return;
  (w as Loose)!._html = h;
  w!.innerHTML = h;
}
// The viewer's ⋯ menu (the owner, 2026-11-30: "a Make public button in the right-hand ⋯"): for an artifact, the
// publish links the tile has, in words: Make public, Update to main's version, Unpublish, each the gateway's own
// confirm page in a new tab (the owner confirms there; nothing here publishes), and Copy public link. Where this page
// can't publish (a draft, off the box, no project) a disabled Make public that says why, never nothing. [] for a
// preview, an image, or before the artifact's row is read. Items: { label, href } | { label, copy } | { label, why }.
export function avMoreItems(): Loose[] {
  const AV = viewerState.AV;
  if (!AV?.slug || AV.preview || AV.upload) return [];
  const lib = avLib();
  if (!lib) return [];
  const off = (why: Loose) => [{ label: 'Make public', why }];
  if (lib.unread) return off(`This page couldn't tell: ${lib.unread}. Reload to try again.`);
  // an earlier version picked from the list (a tree too) is never what goes up; a published tree (the owner's wrapper
  // frames one) is what is up already; a draft never goes up
  if (AV.picked?.earlier) return off(viewer() ? 'Only the version landed on main can be made public: open it from the Library.' : 'Only the version landed on main can be made public: pick it in the versions list.');
  // a tree a link opened (a viewer tab knows no pick): the published version only when the record or the box says so
  if (String(AV.at).startsWith('tree:')) {
    const t = String(AV.at).slice(5), row = (lib.artifacts ?? []).find((x: Loose) => x.slug === AV.slug && x.at === 'main');
    // the box's copy counts only when it is this checkout's (its project, its root), as publicState judges it
    const proj = lib.public?.project, e: Loose = proj && shell.PUBLIC && Object.hasOwn(shell.PUBLIC as Loose, proj) ? (shell.PUBLIC as Loose)[proj] : null;
    const up = row?.published?.tree === t || (!!e && e.root === lib.public?.root && e.artifacts?.[AV.slug] === t);
    return off(up ? "This is the published version: open main's version to update or unpublish it." : viewer() ? 'Only the version landed on main can be made public: open it from the Library.' : 'Only the version landed on main can be made public: pick it in the versions list.');
  }
  if (AV.at !== 'main') return off(viewer() ? 'Only the version landed on main can be made public: open it from the Library.' : 'Only the version landed on main can be made public: pick it in the versions list.');
  const a = (lib.artifacts ?? []).find((x: Loose) => x.slug === AV.slug && x.at === 'main');
  if (!a) return off('Only an artifact landed on main can be made public, and this one isn\'t yet.');
  // the box's address (<port>.<box> or this project's <project>.<box>) is where the gateway's pages are, and the
  // gateway's header is how this page knows it is behind one, as the tile does: a host that only looks like the box's
  // (a first label that is the project's name) without it gets no link that leads nowhere
  const me = shell.PUBLIC ? publicHere(location, lib) : null;
  if (!me) return off("Publishing happens on the cloud box: open this page at the box's address to make it public.");
  const L = publicLinks(me), slug = a.slug;
  const noProject = off('Set project in settings.md to make it public from here: it is part of every public link.');
  // broken on main: nothing new goes up, but a copy the box still serves can come down
  if (a.error) return [...off(`It is broken on main, so it can't be made public: ${a.error}`), ...(me.project && shell.PUBLIC && publicState(a, shell.PUBLIC, me).state === 'public' ? [{ label: 'Unpublish', href: L.unpublish(slug) }] : [])];
  if (a.private) { const ps = publicState(a, shell.PUBLIC, me); return [...off('Private: never published, and only the owner clears that.'), ...(ps.actions.includes('unpublish') && me.project ? [{ label: 'Unpublish', href: L.unpublish(slug) }] : ps.actions.includes('forget') ? [{ label: 'Forget', forget: slug }] : [])]; }
  // publicState's actions, as the Library card's ⋯ has them (a port host with no project can restore, as there);
  // Unpublish and the public link name the project, so they need one
  const items = publicState(a, shell.PUBLIC, me).actions.filter((x: Loose) => me.project || !['copy', 'unpublish'].includes(x)).map((x: Loose) => (({
    publish: { label: 'Make public', href: L.publish([slug]) },
    // published, not live on this box: it goes up again at main's version
    restore: { label: 'Make public', href: L.publish([slug]) },
    review: { label: 'Make public', href: L.publish([slug]) },
    update: { label: 'Update to main\'s version', href: L.publish([slug]) },
    copy: { label: 'Copy public link', copy: L.page(slug) },
    unpublish: { label: 'Unpublish', href: L.unpublish(slug) },
  }) as Loose)[x]).filter(Boolean);
  return items.length ? items : noProject;
}
// drawn only when it changes (a poll leaves it open); hidden with nothing to offer
export function avMoreDraw() {
  const wrap = document.querySelector('.av-more-wrap') as Loose, menu = $('av-more-menu') as Loose;
  if (!wrap || !menu) return;
  const items = avMoreItems();
  const h = items.map((x: Loose) => (x.href ? `<a role="menuitem" href="${esc(x.href)}" target="_blank" rel="noopener noreferrer">${esc(x.label)}</a>`
    : x.copy ? `<button type="button" role="menuitem" data-copy="${esc(x.copy)}">${esc(x.label)}</button>`
    : x.forget ? `<button type="button" role="menuitem" data-forget="${esc(x.forget)}">${esc(x.label)}</button>`
    : `<button type="button" role="menuitem" disabled aria-disabled="true">${esc(x.label)}</button><p class="av-pop-msg av-more-why">${esc(x.why)}</p>`)).join('');
  if (!h && !menu.hidden) avPop(menu, false);
  wrap.hidden = !h;
  if (menu._html === h) return;
  menu._html = h;
  menu.innerHTML = h;
}
// a preview's Start and Stop (today's data-preview-start|stop buttons, so the page's handler presses them), from
// previewState's actions on this poll's row; none in a viewer tab (no row)
export function avRunButtons() {
  if (viewer() || !viewerState.AV?.preview) return '';
  const p = ((shell.DATA as Loose)?.library?.previews ?? []).find((x: Loose) => x.name === viewerState.AV.preview);
  if (!p) return '';
  const { actions } = previewState(p, Date.now()), n = esc(p.name);
  return `${actions.includes('start') ? `<button type="button" class="ghost av-pill" data-preview-start="${n}">Start</button>` : ''}${actions.includes('stop') ? `<button type="button" class="ghost av-pill" data-preview-stop="${n}">Stop</button>` : ''}`;
}
// rewritten only when its HTML changes: a press's "Starting…" stays until the preview's state does
export function avRunDraw() {
  const el = $('av-run'), h = avRunButtons();
  if ((el as Loose)!._html === h) return;
  (el as Loose)!._html = h;
  el!.innerHTML = h;
}
// the span beside Start and Stop that press writes a refusal to (e-preview-<name>, the page's only one): named and
// emptied on every opening (showPreview, showArtifact), the same preview's too, never by a poll, so a refusal stays
// while that preview is shown
export function avRunErr(name: Loose) {
  const el = document.querySelector('.av-run-err');
  if (name) el!.id = `e-preview-${name}`; else el!.removeAttribute('id');
  el!.textContent = '';
}
// each poll: the bar drawn again from the data (renderLibrary calls it)
export function avBarPoll() { if (viewerState.AV?.slug) avHeader(); else if (viewerState.AV?.preview) avRunDraw(); }
