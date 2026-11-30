// kit-1002: the viewer bar's versions and actions (index.html's library-versions block). Its three statements that run
// at load are in boot.ts.
import { previewState, publicHere, publicLinks, publicState } from '../../lib/library-items';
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
// a pop (the version list, the tile's menu) opened or closed, its pill saying so
export function avPop(el: Loose, open: Loose) {
  el.hidden = !open;
  (el.id === 'av-vers' ? $('av-ver') : $('av-pub'))?.setAttribute('aria-expanded', String(open));
}
export function avPopsClose() { for (const id of ['av-vers', 'av-pub-menu']) { const el = $(id); if (el && !el.hidden) avPop(el, false); } }
// the list: loading, then the versions in kit-172's order (drafts, landed, earlier), the shown one selected
export async function avVersOpen() {
  const list = $('av-vers'), slug = viewerState.AV?.slug;
  if (!slug) return;
  list!.innerHTML = '<p class="av-pop-msg">Loading…</p>';
  avPop(list, true);
  const d = await avVersions(slug);
  if (viewerState.AV?.slug !== slug || list!.hidden) return;
  list!.innerHTML = !d ? '<p class="av-pop-msg">Versions could not be read</p>'
    : d.versions.map((v: Loose) => { const at = avVersionAt(v); return `<button type="button" role="option" data-at="${esc(at)}" data-earlier="${v.kind === 'earlier' ? '1' : ''}" aria-selected="${at === viewerState.AV.at}">${esc(avVersionLabel(v))}</button>`; }).join('');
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
// The Public tile (an artifact, its landed version shown, in the dashboard): publicState's word and the gateway's page
// for it, in a new tab (its owner-only confirm page); with an update, a menu of Update and Unpublish (so Unpublish stays
// reachable). Off a box or with no project: the recorded state, disabled, saying why. '' where it is hidden.
export function avPublicTile() {
  if (viewer() || !viewerState.AV?.slug || viewerState.AV.at !== 'main' || viewerState.AV.picked?.earlier) return '';
  const lib = (shell.DATA as Loose)?.library;
  const a = (lib?.artifacts ?? []).find((x: Loose) => x.slug === viewerState.AV.slug && x.at === 'main' && !x.error);
  if (!a) return '';
  const me = shell.PUBLIC ? publicHere(location, lib) : null;
  const ps = publicState(a, shell.PUBLIC, me);
  const globe = '<i class="icon-globe" aria-hidden="true"></i>';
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
// drawn only when it changes, so a poll leaves an open menu alone
export function avPubDraw() {
  const w = document.querySelector('.av-pub-wrap'), h = avPublicTile();
  if ((w as Loose)!._html === h) return;
  (w as Loose)!._html = h;
  w!.innerHTML = h;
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
