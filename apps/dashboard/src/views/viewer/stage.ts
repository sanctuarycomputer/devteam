// kit-1000: the viewer's stage (index.html 6885-7232 and 7915-8021 at 38e0ef29), statement for statement: the
// stage's state, showArtifact, the live reload, previews, open and close, and the record-card and menu clicks. The
// notes (7233-7914) are kit-1086's, behind ./notes (spec, The notes stub).
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { flash, unflash } from '../../shared/flash/flash';
import { peekHead } from '../../shared/shell/shell';
import { avUploadOff } from '../attachments';
import { goHead, route } from '../data';
import { dataState } from '../data/state';
import { avKindDraw, avPopsClose, avPubDraw, avRunDraw, avRunErr, avVerDraw } from '../library';
import { avVersionAt, avVersionLabel, avVersions } from '../library/versions';
import { peekFor, peekIsOpen } from '../peeks';
import { reviewState } from '../review/state';
import { headFor, parseHead } from '../shell';
import { $ } from '../shell/page';
import { shell, viewer } from '../shell/state';
import { avFrameLoad, tsFrame, tsPost } from '../thread';
import { tGoRoute } from '../threads-core';
import { tsPins } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { artHref } from '../words';
import { avNotes, avRemindHide, avRemindShow, avRemindTake, avStep, bootViewerNotes, tShot } from './notes';
import { viewerNotesState } from './notes/state';
import { viewerState } from './state';
import { replaceEntry } from '../shell/pop';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// ---- artifacts: a page the fleet drew, in a centered frame; the server's sandbox policy holds it ----
// kit-1000: AV: viewerState (./state) holds it (index.html:6886)
// set by the question link that opens it, read once: the header's "Changed since this question was asked"
export let AV_NOTE: Loose = null;
// a viewer opened from the dashboard closes back to it; one opened from a link goes to the page its stamp names
export let AV_FROM = false;
// kit-1000: the page's own AV_FROM, the one a test reads and writes (spec, Globals and values)
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'AV_FROM', { get: () => AV_FROM, set: (v: Loose) => { AV_FROM = v; }, configurable: false });
}
// kit-1000: avFocus: viewerState (./state) holds it (index.html:6891)
// The frame's own moves add entries to the joint history, so a close by history.back() after one only steps the
// frame back (kit-141): AV_NAVS counts them since the viewer opened, AV_RET is the head it was opened over (the
// router's LAST_HEAD then), and AV_LOADS each frame element's loads of a src.
// kit-1000: AV_NAVS, AV_RET: viewerState (./state) holds them (index.html:6895)
// Set once a frame Escape has closed the viewer (kit-141 final-1 F1): the frame's Escapes then close nothing
// until the next route, the viewer's opening or the stage frame's next load, so a page that posts a burst
// of them walks the tab back at most once. Only the frame's Escape: X, the scrim and the dashboard's own
// Escape are never held, so a close that routes nothing (a back that only steps the frame) can't lock it.
// kit-1000: AV_FRAME_ESC: viewerState (./state) holds it (index.html:6900)
// kit-1000: AV_LOADS: viewerState (./state) holds it (index.html:6901)
// A frame of its own for each page set on it: a new frame's first load replaces its about:blank and adds no
// entry, where a second src on the same frame adds one. Its load is listened for once it is in the document,
// so the about:blank load of its insertion is never heard.
export function avFreshFrame(id: Loose) {
  const old = $(id), f = old!.cloneNode(false);
  (f as Loose).removeAttribute('src');
  old!.replaceWith(f);
  f.addEventListener('load', avFrameLoad);
  return f;
}
// The titles /api/view said (viewerHead.status), by where the version is served (artSrc): for one the Library has no row
// of, its data being older than the artifact. By version, not on AV, which every route to the same stage makes anew.
const servedTitles = new Map<string, string>();
export function avHeader() {
  const rows = ((shell.DATA as Loose)?.library?.artifacts ?? []).filter((x: Loose) => x.slug === viewerState.AV.slug);
  const a = rows.find((x: Loose) => x.at === viewerState.AV.at);
  // a picked earlier version has no row (it is a tree): the title it has stays, so a poll never resets it to the slug
  // with no row: the title /api/view said, else another listed version's, as the ask before a close has it (avRemindTake)
  const title = a ? !a.error && a.title : servedTitles.get(artSrc(viewerState.AV.slug, viewerState.AV.at)) ?? rows.find((x: Loose) => x.title)?.title;
  if (!viewerState.AV.picked?.earlier) $('av-title')!.textContent = title || viewerState.AV.slug;
  avKindDraw(rows.length ? (a ?? rows[0]).kind ?? 'mock' : null);
  avVerDraw();
  avPubDraw();
}
// Where an artifact's page is served: main, a draft's worktree, or a published version by its tree.
export const artSrc = (slug: Loose, at: Loose) => `/artifact/${at === 'main' ? 'main' : String(at).startsWith('tree:') ? `tree/${String(at).slice(5)}` : String(at).startsWith('origin:') ? `origin/${encodeURIComponent(String(at).slice(7))}` : `wt/${encodeURIComponent(at)}`}/${slug}/`;
// Its viewer, in a tab of its own.
export const artViewer = (slug: Loose, at: Loose) => `/view/artifact/${encodeURIComponent(slug)}${at && at !== 'main' ? `?${new URLSearchParams({ at })}` : ''}`;
// The stage's lens state (spec §4, §6): what is on the stage, where its lens's messages may go (an
// artifact's opaque origin takes '*'; a preview's lens, its own origin), the ids minted for real
// pointer events, the last reply, and where the lens says each pinned anchor is now (keyed by a
// thread's id). An artifact's: the page and its #hash as the lens says them, so a note follows its
// view. A preview's: its name, the lens's origin, and its app's route, viewport and last
// errors as the lens said them; the session that offered it and whether it answers, for the bar.
// draws: the layer's redraws (tsDrawSoon), counted so a flood of moves is seen to cost one a frame.
// kit-1000: TS: viewerState (./state) holds it (index.html:6932)
// What the lens was asked and has not answered, let go: a waiting click hears it is gone (the page it
// pointed at is no longer there, so it starts nothing), and no reply to a question from before is taken.
export function tsForget() {
  for (const f of [...viewerState.TS.waiters.values()]) f({ gone: true });
  viewerState.TS.waiters.clear();
  viewerState.TS.minted.clear();
  viewerState.TS.hit = null;
}
export function tsSet(kind: Loose, info: Loose = {}) {
  tsForget();
  // fpSerial and fpGone: the draft poll's (avLiveReload) stage and whether a 404 stopped it, kept in TS so an
  // image over the stage (kit-171's avUnderTake/avUnderGive) keeps them with the rest
  Object.assign(viewerState.TS, { kind, slug: null, at: null, fp: null, mainFp: null, fpNow: null, mainFpNow: null, path: null, hash: '', name: null, route: null, viewport: null, errors: [], origin: null, session: null, up: null, target: '*', ready: false, watch: '', last: null, fpSerial: avLiveReload.serial(), fpGone: false }, info);
  for (const m of [viewerState.TS.rects, viewerState.TS.keyOf, viewerState.TS.watching]) m.clear();
  avHint();
}
// showArtifact's count of canvas asks (index.html's showArtifact.canvasAsk): only the last one's answer moves the page
let canvasAsk = 0;
// The stage, in the dashboard or as a viewer tab: the page in its frame, the bar, and the lens's
// state for it. title: the viewer's (from /api/view); the dashboard's comes from its data.
// picked: a version picked from the bar's list ({ at, label, earlier }), which keeps the versions this open has read.
// anchor: '#…' to frame the page at (a viewer tab's own hash, kit-106), kept by a live reload.
export function showArtifact(slug: Loose, at: Loose, { title = null, note = null, fp = null, mainFp = null, picked = null, anchor = '', canvas = null }: Loose = {}) {
  // A canvas goes to its own page (kit-665), every open of the frame viewer coming here: the address replaced
  // (no Back into it) by /view/canvas/<slug> while it is open for editing, else ?at=main, at the node of the
  // open thread when its subject is this canvas with anchor.node. The Library's rows of the slug decide at
  // once (canvas on any row; a draft row canvas_open: the branch); with none (a viewer tab, a cold link before
  // the data), the canvas doc is asked at main and on its branch (a 200 to either: a canvas; the second's, or
  // its 503 of newer edits held elsewhere, kit-1848: open), the stage shown meanwhile, and only a stage still on the slug moves. A caller that knows (canvas:
  // a viewer tab, from /api/view) skips the asking: none for another artifact, the branch's alone for a canvas. Not in the owner wrapper's
  // frame (a viewer tab framed): the gateway grants that frame only the published tree.
  if (!(viewer() && window.parent !== window)) {
    const canvasGo = (open: Loose) => {
      const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
      const s = t?.subject;
      const node = s?.kind === 'artifact' && s.slug === slug && typeof s.anchor?.node === 'string' ? s.anchor.node : null;
      location.replace(`/view/canvas/${encodeURIComponent(slug)}${open ? '' : '?at=main'}${node === null ? '' : `#node=${encodeURIComponent(node)}`}`);
    };
    const rows = ((shell.DATA as Loose)?.library?.artifacts ?? []).filter((x: Loose) => x.slug === slug);
    if (rows.some((x: Loose) => x.canvas === true)) return void canvasGo(rows.some((x: Loose) => x.at !== 'main' && x.canvas === true && x.canvas_open === true));
    if (!rows.length && canvas !== false) {
      const mine = ++canvasAsk;
      const doc = async (q: Loose) => { try { const r = await fetch(`/api/canvas/doc?${new URLSearchParams(q)}`, { cache: 'no-store' }); if (r.status === 503) return ['held', 'kept'].includes((await r.json().catch(() => null))?.why); r.body?.cancel().catch(() => {}); return r.status === 200; } catch { return false; } };
      (async () => {
        const [onMain, open] = await Promise.all([canvas === true ? true : doc({ slug, at: 'main' }), doc({ slug })]);
        if ((onMain || open) && canvasAsk === mine && viewerState.AV?.slug === slug && !$('artifact-view')!.hidden) canvasGo(open);
      })();
    }
  }
  // a viewer opening ends the reminder of the last close (kit-148)
  avRemindHide();
  const src = artSrc(slug, at) + anchor;
  const keep = picked && viewerState.AV?.slug === slug ? viewerState.AV : null;
  viewerState.AV = { at, slug, picked, vers: keep?.vers ?? null, known: keep?.known ?? null };
  // a dropped image the stage showed gone, the bar's controls back (kit-171)
  avUploadOff();
  // the bar's lists closed, a preview's buttons and error span gone
  avPopsClose();
  avRunDraw();
  avRunErr(null);
  if (title) {
    $('av-title')!.textContent = title;
    avKindDraw(null);
    avVerDraw();
    avPubDraw();
  } else {
    avHeader();
    // no row of the artifact at all, and its title not known (main's, opened unasked): asked, the stage up meanwhile
    if (!servedTitles.has(artSrc(slug, at)) && !((shell.DATA as Loose)?.library?.artifacts ?? []).some((x: Loose) => x.slug === slug)) {
      viewerHead.status(slug, at).then(() => { if (viewerState.AV?.slug === slug && viewerState.AV.at === at) avHeader(); });
    }
  }
  // an earlier version picked from the list is read-only, and says so
  const said = picked?.earlier ? `Showing ${picked.label}, read-only` : note;
  $('av-note')!.hidden = !said;
  $('av-note')!.textContent = said ?? '';
  ($('av-tab') as Loose)!.href = artViewer(slug, at);
  // fp and mainFp are what the frame loads now; on the stage already shown its frame isn't loaded
  // again, so what it loaded stays, and what is given is only the latest seen (a draft's own: its poll's, avLiveReload)
  if (viewerState.TS.kind !== 'artifact' || viewerState.TS.slug !== slug || viewerState.TS.at !== at) tsSet('artifact', { slug, at, fp, mainFp, fpNow: fp, mainFpNow: mainFp });
  else Object.assign(viewerState.TS, { fpNow: avLiveReload.draft(at) ? viewerState.TS.fpNow : fp ?? viewerState.TS.fpNow, mainFpNow: mainFp ?? viewerState.TS.mainFpNow });
  $('pv-frame')!.hidden = true;
  $('pv-frame')!.removeAttribute('src');
  $('av-frame')!.hidden = false;
  // the src opened kept on the frame (a fresh frame is its clone): a live reload judges the page's own
  // anchor by it, never by a src an earlier reload gave its #hash (kit-142)
  if ($('av-frame')!.getAttribute('src') !== src) { const f = avFreshFrame('av-frame'); (f as Loose).dataset.opened = src; (f as Loose).src = src; }
  $('artifact-view')!.hidden = false;
  avHint();
  (tShot as Loose).close(false);
  (tShot as Loose).missing.clear();
  (avNotes as Loose).draw();
  // the head says the version shown (kit-273): a pick, main's after a gone draft, a link's own
  viewerHead.write();
}
// The reload button says when main's artifact on the stage changed since its frame loaded it (the
// latest fingerprint seen is another), until a press loads it. A draft reloads by itself
// (avLiveReload, kit-106) and never shows it; a published tree never changes.
export function avHint() {
  const stale = viewerState.TS.kind === 'artifact' && viewerState.TS.at === 'main' && !!viewerState.TS.fp && !!viewerState.TS.fpNow && viewerState.TS.fp !== viewerState.TS.fpNow;
  const b = $('av-reload');
  b!.classList.toggle('stale', stale);
  b!.title = stale ? 'A newer version is ready: reload to see it' : 'Load the page again';
  // a picked earlier version is read-only: nothing to reload
  b!.hidden = !!viewerState.AV?.picked?.earlier;
}
// The fingerprints just seen for an artifact there (null: not known), taken only while the stage
// shows it; a published tree never changes, so it is never checked. A draft's own comes from its
// poll alone (avLiveReload): a slower read begun before an edit would set it back. On main, a newer
// one loads the frame again by itself with a draft's own reload (kit-750, ruling A1, superseding
// kit-206's outline for main; kit-753): a fresh frame, on the page and #hash the owner moved to, or
// the anchor the address carried. A frame loaded before any fp was known only takes it. A stale
// answer seen after a newer one loads main's current page twice more (TS.fp set back to the older fp,
// then forward at the next answer), harmless: the dashboard reads /api/data one at a time, and a viewer tab asks /api/view one at a time.
export function avFpSeen(fp: Loose, mainFp: Loose, slug: Loose, at: Loose) {
  if (viewerState.TS.kind !== 'artifact' || viewerState.TS.slug !== slug || viewerState.TS.at !== at || String(at).startsWith('tree:')) return;
  if (fp && at === 'main' && fp !== viewerState.TS.fp) {
    if (viewerState.TS.fp) avLiveReload.reload();
    viewerState.TS.fp = fp;
  }
  if (fp && !avLiveReload.draft(at)) viewerState.TS.fpNow = fp;
  if (mainFp) viewerState.TS.mainFpNow = mainFp;
  avHint();
}
// A draft on the stage reloads by itself when its files change (kit-106): every 2 s while the page is
// seen, and at once when it is shown again, it asks /api/artifact-fp (a stat-only fingerprint, the
// responder contract's artifact-fp@1), one ask at a time, given up after 5 s. A new fingerprint loads
// the frame again in a fresh frame (no history entry, no move counted for the close: kit-141), at its
// src (its anchor kept) or the page of the artifact its lens last named, and, when the src has no anchor
// of its own, at the view (#hash) it last named (kit-142, d-20261120-205438165: a note placed on #tab2
// keeps its pin across a save; a page the change removed loads the src opened instead, kit-755); the
// scroll position isn't kept (the frame is opaque-origin). A 404 says the draft is gone, links main's version (shown in place),
// and stops for this stage. main and a published tree are never asked about, nor a framed viewer tab
// (the owner wrapper, which may hold a gone draft in place under its own note). An answer is the page's
// only if its stage (TS.fpSerial) is still the one asked under, and only a { fp: string } is taken.
export let avLiveReload: Loose;
// A preview's viewer, in a tab of its own.
export const pvViewer = (name: Loose) => `/view/preview/${encodeURIComponent(name)}`;
// The bar for a preview: the session that offered it, its app's route, whether it answers.
export function tsBar() {
  if (viewerState.TS.kind !== 'preview') return;
  $('av-where')!.textContent = [viewerState.TS.session ? `from ${viewerState.TS.session}` : '', viewerState.TS.route || '', viewerState.TS.up === true ? 'live' : viewerState.TS.up === false ? 'not answering' : ''].filter(Boolean).join(' · ');
  // a preview has no versions: the pill is plain, not pressable
  const v = $('av-ver');
  (v as Loose)!.disabled = true;
  v!.classList.add('plain');
  v!.classList.remove('amber');
}
// The stage on a preview: its lens where it is served (info: /api/view's, null when it said nothing),
// framing the app at its root. A relay this page's own ask just opened is missing from the policy the
// page loaded with (decision 6): a viewer tab loads again, once (a preview's viewer has no grant in
// its address to keep), and says it is doing so ('reload'); the stage here says to reload rather than
// reloading the whole dashboard.
export function showPreview(name: Loose, info: Loose) {
  // a viewer opening ends the reminder of the last close (kit-148)
  avRemindHide();
  const seen = `devteam.preview.reloaded.${name}`;
  if (info?.opened && viewer()) { try { if (!sessionStorage.getItem(seen)) { sessionStorage.setItem(seen, '1'); location.reload(); return 'reload'; } } catch {} }
  else { try { sessionStorage.removeItem(seen); } catch {} }
  viewerState.AV = { preview: name };
  // an artifact's notes are none of a preview's
  $('av-notes')!.hidden = true;
  (tShot as Loose).close(false);
  // a dropped image the stage showed gone, the bar's controls back (kit-171); Reload as every preview has it
  avUploadOff();
  $('av-reload')!.hidden = false;
  // the bar: no versions to list, no tile; Start and Stop from the data, the error span named for this preview
  avPopsClose();
  avKindDraw('preview');
  avPubDraw();
  avRunErr(name);
  avRunDraw();
  $('av-title')!.textContent = info?.label || name;
  ($('av-tab') as Loose)!.href = pvViewer(name);
  const note = !info ? 'This preview is not offered here now' : !info.lens ? "This box's gateway doesn't show previews in a viewer yet; open its link instead" : info.opened ? 'Reload to view this preview' : null;
  $('av-note')!.hidden = true;
  $('av-note')!.textContent = '';
  // what the viewer can't show is a warning flash above it (kit-739): in the viewer tab's zone, else the page's
  if (note) flash({ key: `viewer:${name}`, tone: 'warning', clears: 'fix', at: 'viewer', text: note, action: info?.opened ? { label: 'Reload', run: () => location.reload() } : undefined });
  else unflash(`viewer:${name}`);
  // what goes to the lens goes to its origin only; with none known, nothing is framed to hear it
  if (viewerState.TS.kind !== 'preview' || viewerState.TS.name !== name || viewerState.TS.origin !== (info?.origin ?? null)) tsSet('preview', { name, route: '/', target: info?.origin ?? 'null', origin: info?.origin ?? null, session: info?.session ?? null });
  viewerState.TS.up = info?.up ?? null;
  tsBar();
  $('av-frame')!.hidden = true;
  $('av-frame')!.removeAttribute('src');
  const src = info?.lens ? `${info.lens}?${new URLSearchParams({ route: '/' })}` : null;
  const f = src && $('pv-frame')!.getAttribute('src') !== src ? avFreshFrame('pv-frame') : $('pv-frame');
  (f as Loose)!.hidden = !info?.lens;
  if (!src) (f as Loose)!.removeAttribute('src');
  else if ((f as Loose)!.getAttribute('src') !== src) (f as Loose)!.src = src;
  $('artifact-view')!.hidden = false;
  return null;
}
export const previewInfo = async (name: Loose) => { try { const r = await fetch(`/api/view?${new URLSearchParams({ kind: 'preview', name })}`); return r.ok ? await r.json() : null; } catch { return null; } };
// #preview/<name>: the stage here, over the scrim, as an artifact's
export async function openPreview(raw: Loose) {
  // raw: p's value after preview/ (kit-273): the name, and the route its app was on (?route=)
  const q = raw.indexOf('?');
  let name: Loose = null;
  try { name = decodeURIComponent(q < 0 ? raw : raw.slice(0, q)); } catch {}
  const route = q < 0 ? null : new URLSearchParams(raw.slice(q + 1)).get('route');
  if (!/^[a-z]{3,7}-[a-z]{3,7}(?:-[1-9]\d?)?$/.test(name ?? '')) return void viewerHead.drop();
  // whether the router had routed before this one, read before the await: the router sets it as soon as this returns
  const routed = dataState.ROUTED, h0 = location.hash;
  const info = await previewInfo(name);
  // the owner went elsewhere while it was asked
  if (location.hash !== h0) return;
  // the focus it was opened from, taken now: the await above is long enough for it to move
  if (!viewerState.AV) { AV_FROM = routed; viewerState.avFocus = document.activeElement; }
  showPreview(name, info);
  viewerHead.go(route);
  $('scrim')!.hidden = false;
  document.body.classList.add('overlay-open');
  // opened over the open panel, it is on top of it at 900px and below (final-1 F1)
  if (!document.body.classList.contains('av-open')) document.body.classList.toggle('th-under-av', document.body.classList.contains('threads-open'));
  // the Inbox button floats above the stage (kit-89 spec §2.7)
  document.body.classList.add('av-open');
  document.body.style.overflow = 'hidden';
  $('av-close')!.focus();
}
// raw: the viewer's p (kit-273), artifact/<main|wt/<w>|tree/<id>>/<slug>[?path=<page>], or an old head whose version p
// can't name (a remote draft's, wt/origin:…). A draft or an earlier version is asked of /api/view first, on a new
// stage only: one this checkout can't serve (404) shows main's at its first page, saying so, as the viewer tab does.
export function openArtifact(raw: Loose) {
  const q = raw.indexOf('?');
  const m = /^artifact\/(main|wt\/([^/]+)|tree\/([0-9a-f]{40}|[0-9a-f]{64}))\/([^/]+)$/.exec(q < 0 ? raw : raw.slice(0, q));
  let at: Loose = null, slug: Loose = null;
  if (m) try { at = m[1] === 'main' ? 'main' : m[3] ? `tree:${m[3]}` : decodeURIComponent(m[2]); slug = decodeURIComponent(m[4]); } catch {}
  // the page p names (the router's peekHead kept it only if the server can serve it), none for index.html
  const page = q < 0 ? null : new URLSearchParams(raw.slice(q + 1)).get('path');
  const note = AV_NOTE, show = viewerNotesState.SHOW_NOTE;
  AV_NOTE = null;
  viewerNotesState.SHOW_NOTE = null;
  if (!at || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug ?? '')) return void viewerHead.drop();
  // whether the router had routed before this one, read now: it sets it as soon as this returns
  const routed = dataState.ROUTED, h0 = location.hash, av0 = viewerState.AV;
  const shows = (a: Loose) => !!viewerState.AV && !viewerState.AV.preview && viewerState.AV.slug === slug && viewerState.AV.at === a;
  const open = (at: Loose, page: Loose, said: Loose) => {
    if (!viewerState.AV) { AV_FROM = routed; viewerState.avFocus = document.activeElement; }
    const arts = (shell.DATA as Loose)?.library?.artifacts ?? [];
    const mainFp = arts.find((x: Loose) => x.slug === slug && x.at === 'main')?.fp ?? null;
    // a draft the Library doesn't list while main's is listed is the same as main's; only for a new
    // stage, as one gone while it was shown is listed nowhere either
    const fresh = viewerState.TS.kind !== 'artifact' || viewerState.TS.slug !== slug || viewerState.TS.at !== at;
    const fp = arts.find((x: Loose) => x.slug === slug && x.at === at)?.fp ?? (fresh && at !== 'main' && !String(at).startsWith('tree:') ? mainFp : null);
    // Show me (kit-145): the first load is the note's own page and view; another version shown in an open viewer is
    // a move of the viewer's, counted for the close, which still lands where the viewer was opened over
    const shown = show && show.head === artHref(slug, at) && threadsPanelState.TL.threads.find((x: Loose) => x.id === show.id), spot = shown && (avStep as Loose).where(shown);
    if (shown && viewerState.AV) viewerState.AV_NAVS++;
    // where the frame is: on the stage shown already, the page it is on stays (the head p wrote names it), unless the
    // head names another; on a new stage, the page the head names
    const on = $('av-frame')!.getAttribute('src') ?? '', base = artSrc(slug, at);
    const keep = !fresh && on.startsWith(base) && (page === null || page === viewerState.TS.path) ? on.slice(base.length) : null;
    // routed again on the stage shown (the panel opened, say): the version picked and what the bar said stay
    const was = shows(at) ? { picked: viewerState.AV.picked, said: $('av-note')!.hidden ? null : $('av-note')!.textContent } : null;
    showArtifact(slug, at, { note: said ?? note ?? (was?.picked?.earlier ? null : was?.said ?? null), fp, mainFp, picked: was?.picked ?? null, anchor: spot ? spot.file + (spot.vh ?? '') : keep ?? page ?? '' });
    // an earlier version a link names: its words and read-only, as if picked from the list, once the list is read
    if (!was && String(at).startsWith('tree:')) {
      const av = viewerState.AV;
      avVersions(slug).then((d: Loose) => {
        const v = d?.versions?.find((x: Loose) => avVersionAt(x) === at);
        if (!v || viewerState.AV !== av || av.picked) return;
        // the frame where it is now: the page it was opened at, or moved to since
        const now = $('av-frame')!.getAttribute('src') ?? '';
        showArtifact(slug, at, { note: said ?? note, fp: null, mainFp, picked: { at, label: avVersionLabel(v), earlier: v.kind === 'earlier' }, anchor: now.startsWith(base) ? now.slice(base.length) : '' });
      });
    }
    if (shown) (avStep as Loose).to(shown, { gone: show.gone, opening: true });
    $('scrim')!.hidden = false;
    document.body.classList.add('overlay-open');
    // opened over the open panel, it is on top of it at 900px and below (final-1 F1)
    if (!document.body.classList.contains('av-open')) document.body.classList.toggle('th-under-av', document.body.classList.contains('threads-open'));
    // the Inbox button floats above the stage (kit-89 spec §2.7)
    document.body.classList.add('av-open');
    document.body.style.overflow = 'hidden';
    $('av-close')!.focus();
  };
  // one the Library lists is there to show (as an open from its card always was); only one it doesn't is asked
  const listed = ((shell.DATA as Loose)?.library?.artifacts ?? []).some((x: Loose) => x.slug === slug && x.at === at);
  if (shows(at) || listed || at === 'main' || String(at).startsWith('origin:')) return void open(at, page, null);
  viewerHead.status(slug, at).then((st: Loose) => {
    // the owner went elsewhere while it was asked, or the stage changed under the same head (kit-1478)
    if (location.hash !== h0 || viewerState.AV !== av0) return;
    if (st !== 404) return void open(at, page, null);
    open('main', null, String(at).startsWith('tree:') ? 'Not that version: this is the one on main' : 'Not the draft: this is the one on main');
  });
}
export function closeArtifact() {
  if (!viewerState.AV) return false;
  // what the reminder needs of the artifact let go of (kit-148), while it is still the one shown
  const taken = avRemindTake();
  // an ask still up goes with the viewer (kit-937: Back, a link, while it shows)
  viewerNotesState.AV_REMIND.askHide();
  viewerState.AV = null;
  tsSet(null);
  tsPins();
  $('artifact-view')!.hidden = true;
  // a dropped image the stage showed gone with it (kit-171)
  avUploadOff();
  // both frames let go of, with their history: the next page shown gets a new one
  avFreshFrame('av-frame');
  (avFreshFrame('pv-frame') as Loose).hidden = true;
  // a drawer or a review it was opened over stays, with its scrim
  if (!reviewState.RV) document.body.classList.remove('overlay-open');
  document.body.classList.remove('av-open');
  if (!peekIsOpen() && !reviewState.RV) { $('scrim')!.hidden = true; document.body.style.overflow = ''; }
  viewerState.avFocus?.focus?.();
  // the reminder after the focus is back where the close put it: it takes none
  avRemindShow(taken);
  // the ask's Hand over and close (kit-937): what it said, in the card's place
  (avRemindShow as Loose).said();
  return true;
}
// After a frame move, where the close lands, in place of the viewer's entry: over a page, that page as it was
// with the panel's th and t as they are now (the carry's rule); over a peek, the peek, over the page its stamp
// names (kept current while the viewer was up), depth 1. Never goHead (its stamp is from the viewer's own) nor a
// cold stampFor (a ticket peek would go over #board, without th).
export function avReturn() {
  const now = history.state?.page || '#library', r = parseHead(viewerState.AV_RET || '#library', SHELL_ROUTES);
  if (r.link !== undefined || r.legacy) return { head: viewerState.AV_RET, stamp: { page: now, depth: 1, openedHere: false } };
  const c = parseHead(now, SHELL_ROUTES), s = { ...r.state };
  delete s.th;
  delete s.t;
  if (c.link === undefined && !c.legacy && c.state.th !== undefined) s.th = c.state.th;
  if (c.link === undefined && !c.legacy && c.state.t !== undefined) s.t = c.state.t;
  const head = headFor({ page: r.page, state: s });
  // over a p head (kit-268): the peek, stamped over its page without p, so its close lands on that page
  if (s.p !== undefined) {
    const page = { ...s };
    delete page.p;
    return { head, stamp: { page: headFor({ page: r.page, state: page }), depth: 1, openedHere: false } };
  }
  return { head, stamp: { page: head, depth: 0, openedHere: false } };
}
// The viewer on screen as the head's p (dashboard-shell@2 §6, kit-273): the artifact at the version and on the page it
// shows, or the preview on the route its app is on (one this page would send it, tGoRoute); null for none, and for a
// version p can't name (a remote draft, origin:…), whose head stays its old one (artHref).
export const viewerHead: Loose = () => {
  if (!viewerState.AV) return null;
  if (viewerState.AV.preview) {
    const r = viewerState.TS.kind === 'preview' && viewerState.TS.name === viewerState.AV.preview ? tGoRoute(viewerState.TS.route ?? '/', viewerState.TS.origin) : null;
    return `preview/${viewerState.AV.preview}${r && r !== '/' ? `?${new URLSearchParams({ route: r })}` : ''}`;
  }
  const at = String(viewerState.AV.at);
  if (at.startsWith('origin:')) return null;
  const path: Loose = viewerState.TS.kind === 'artifact' && viewerState.TS.slug === viewerState.AV.slug && viewerState.TS.at === viewerState.AV.at && viewerState.TS.path && viewerState.TS.path !== 'index.html' ? viewerState.TS.path : null;
  return peekHead(`artifact/${at === 'main' ? 'main' : at.startsWith('tree:') ? `tree/${at.slice(5)}` : `wt/${at}`}/${viewerState.AV.slug}${path ? `?${new URLSearchParams({ path })}` : ''}`, SHELL_ROUTES);
};
// The head written to say it, in place (replaceState, which posts hub-route): the page head under the viewer with this p,
// the rest of the head kept. Only on a head that is the viewer's (a p of a viewer's, or an old head of a remote draft),
// never in a viewer tab, and not while a preview's route is still to be sent (the head names it already).
viewerHead.write = () => {
  if (viewer() || !viewerState.AV || viewerState.AV.goTo) return;
  const cur: Loose = parseHead(location.hash, SHELL_ROUTES);
  const mine = cur.link === undefined && !cur.legacy && /^(artifact|preview)\//.test(cur.state.p ?? '');
  if (!mine && !(cur.legacy && viewerHead.unnamed(location.hash.slice(1)))) return;
  const under: Loose = mine ? cur : parseHead(history.state?.page || '#library', SHELL_ROUTES);
  const v = viewerHead();
  const next = v ? headFor({ page: under.page, state: { ...under.state, p: v } }) : !viewerState.AV.preview ? artHref(viewerState.AV.slug, viewerState.AV.at) : null;
  if (next && next !== location.hash) replaceEntry(history.state, '', next);
};
// The same, for a move the frame's lens says (a preview's route, an artifact's nav; a ready is once a load): at most
// once in 200 ms, as it then stands, never once a message. A page may say moves as fast as it can, and Chrome ignores
// a tab's history writes past a few hundred in 10 s: the owner's next head (a close, a link) among them
viewerHead.soon = () => {
  if (!viewerHead.t) viewerHead.t = setTimeout(() => { viewerHead.t = 0; viewerHead.write(); }, 200);
};
// A viewer's p that names nothing to open (a preview's name no relay gives): the page under it alone, in place
viewerHead.drop = () => {
  const cur: Loose = parseHead(location.hash, SHELL_ROUTES);
  const under = cur.link === undefined && !cur.legacy ? { page: cur.page, state: { ...cur.state, p: undefined } } : parseHead(history.state?.page || '#library', SHELL_ROUTES);
  goHead(headFor(under as Loose), { replace: true });
};
// An old artifact head whose version p can't name: a remote draft's (wt/origin:…), opened as before, never rewritten
viewerHead.unnamed = (raw: Loose) => {
  const m = /^artifact\/wt\/([^/?]+)\//.exec(raw);
  try { return !!m && decodeURIComponent(m[1]).startsWith('origin:'); } catch { return false; }
};
// Whether this checkout serves the artifact at that version (/api/view, as the viewer tab asks it): its status, 0 for no answer;
// the title it says is kept (servedTitles)
viewerHead.status = async (slug: Loose, at: Loose) => {
  let status = 0;
  try {
    const r = await fetch(`/api/view?${new URLSearchParams({ kind: 'artifact', slug, at })}`);
    status = r.status;
    const title = r.ok ? (await r.json())?.title : null;
    if (typeof title === 'string' && title) servedTitles.set(artSrc(slug, at), title);
  } catch {}
  return status;
};
// A preview's route from the head: sent once its lens is ready (go), and only a path of the app's own (tGoRoute, which
// its lens checks again); one that isn't is dropped from the head. None, or the route the app is on: nothing.
viewerHead.go = (route: Loose) => {
  if (!viewerState.AV?.preview || viewerState.TS.kind !== 'preview') return;
  const r = route === null ? null : tGoRoute(route, viewerState.TS.origin);
  if (route !== null && r === null) return void viewerHead.write();
  if (r === null || r === (viewerState.TS.route ?? '/')) return;
  if (viewerState.TS.ready) tsPost({ type: 'go', route: r }); else viewerState.AV.goTo = r;
};
// a viewer tab has nothing to go back to: it never closes. Its first route (a cold link, a reload) has nothing
// of this visit's below it: the page its stamp names, in place. Unmoved, back to the entry below, which has its
// own head: the panel's th and t from under the viewer go with it, as from under a peek (kit-89 spec §2.5). Once
// the frame has moved, back would only move the frame: its entry is replaced by the head it was opened over. A
// thread's card (#talk/) routed again would open the viewer again, moved or not: the page under the card.
export function leaveArtifact() {
  if (viewer() || !viewerState.AV) return;
  // the ask up (kit-937): Escape, the dashboard's or the frame's, takes it away; the viewer stays
  if (viewerNotesState.AV_REMIND.asked) return void viewerNotesState.AV_REMIND.askHide();
  // notes nobody handed over, not held: ask before closing (kit-937)
  // (once the owner has answered it, the close goes ahead)
  const taken = avRemindTake(), answered = viewerNotesState.AV_REMIND.answered;
  viewerNotesState.AV_REMIND.answered = false;
  if (!answered && taken && taken.n > 0 && !(avRemindShow as Loose).held(taken)) return void viewerNotesState.AV_REMIND.askShow(taken);
  if (!AV_FROM || viewerState.AV_RET?.startsWith('#talk/')) {
    const page = history.state?.page || '#library';
    replaceEntry({ page, depth: 0, openedHere: false }, '', page);
    return void route();
  }
  if (viewerState.AV_NAVS === 0) {
    dataState.TH_CARRY = history.state?.page ?? null;
    dataState.TH_CARRY_FROM = location.hash;
    return void history.back();
  }
  const { head, stamp } = avReturn();
  replaceEntry(stamp, '', head);
  route();
}
// kit-1000: ROUTED: data's (dataState and data/router.ts) holds it (index.html:8016)
// The router's history (test/contracts/shell.md §7): HERE is the stamp of what is on screen ({ page, depth, openedHere });
// ROUTE_COLD is true until the visit's first route.
// kit-1000: HERE: data's (dataState and data/router.ts) holds it (index.html:8019)
// kit-1000: ROUTE_COLD: data's (dataState and data/router.ts) holds it (index.html:8020)

// kit-1000: index.html's 7 load statements, in its order (avLiveReload's poll and listener, the policy listener, the
// bar's two buttons and the page's three click listeners), run once from ViewerClient's effect (spec, V/stage.ts)
export function bootViewer() {
  avLiveReload = (() => {
    let serial = 0, inFlight = false, reloads = 0;
    const draft = (at: Loose) => !!at && at !== 'main' && !String(at).startsWith('tree:');
    const due = () => viewerState.TS.kind === 'artifact' && draft(viewerState.TS.at) && !(viewer() && window.parent !== window) && document.visibilityState === 'visible' && !(viewerState.TS as Loose).fpGone && !inFlight;
    // the frame again: its src, or the page (and, the src opened unanchored, the #hash) its lens names
    // when the owner has moved in it. The anchor is the opened src's (showArtifact's), not the frame's now:
    // that holds the #hash the last reload added (kit-142 final-2 F1). A page other than the opened src is
    // asked for first (given up after 5 s): one the change removed (a 404) loads the opened src, with its
    // anchor, in its place, never the server's plain 404, which has no lens to name a page (kit-755).
    // Dropped once a later reload began (the latest wins: it chose from the newer state), or when the stage
    // (TS.fpSerial) or its frame changed while it asked: a frame loaded under an image over the stage would
    // have its load taken as the image's (avFrameLoad), and the stage given back would ignore its lens.
    // The owner's move in the frame while it asked wins (kit-758): a page the frame loaded again (a link
    // followed, the Reload button; AV_LOADS) drops it, that page being newer than the change; a place its
    // lens named anew without a load (a #hash, pushState or replaceState, the page's own or the owner's, or
    // its first ready) starts it again from there, so the change is still loaded, at that place.
    // A step on its way (avStep.sent: ‹, › or Show me) is waited for, as this starts and once it has its
    // answer: until its page loads nothing above sees it, and the page left would be put back over it for
    // good. 3 s in all (until, set by the first wait), however many steps come; then it goes, step or no
    // step. The page loaded after a wait is scrolled to the note the step landed on, by the same word a
    // step that ended early leaves (avStep.land's sent.scroll): the step's own scroll went with its page (kit-1998).
    async function reload(until?: number) {
      const going = () => !!(avStep as Loose).sent && Date.now() < (avStep as Loose).sent.until;
      if (going() && Date.now() < (until ??= Date.now() + 3000)) {
        const stage = (viewerState.TS as Loose).fpSerial;
        return void setTimeout(() => { if ((viewerState.TS as Loose).fpSerial === stage) reload(until); }, 50);
      }
      const f = $('av-frame'), src = f!.getAttribute('src'), mine = ++reloads, { fpSerial, path, hash } = (viewerState.TS as Loose), loads = viewerState.AV_LOADS.get((f as Loose)) ?? 0;
      if (!src) return;
      const opened = f!.dataset.opened ?? src;
      const anchored = opened.includes('#'), at = src.indexOf('#');
      const base = artSrc(viewerState.TS.slug, viewerState.TS.at), file = at < 0 ? src : src.slice(0, at);
      const page = file.startsWith(base) ? file.slice(base.length) || 'index.html' : null;
      const same = viewerState.TS.path === page && (anchored || viewerState.TS.hash === (at < 0 ? '' : src.slice(at)));
      let to = !viewerState.TS.path || page === null || same ? src : base + viewerState.TS.path + (anchored ? '' : viewerState.TS.hash);
      if (to !== opened) {
        const stop = new AbortController(), late = setTimeout(() => stop.abort(), 5000);
        try {
          const r = await fetch(to, { cache: 'no-store', signal: stop.signal });
          r.body?.cancel().catch(() => {});
          if (r.status === 404) to = opened;
        } catch {} finally { clearTimeout(late); }
      }
      if (mine !== reloads || $('av-frame') !== f || (viewerState.TS as Loose).fpSerial !== fpSerial) return;
      if (going() && Date.now() < (until ?? Infinity)) return void reload(until);
      if (loads && (viewerState.AV_LOADS.get((f as Loose)) ?? 0) !== loads) return;
      if (viewerState.TS.path !== path || viewerState.TS.hash !== hash) return void reload(until);
      const off = until ? (avStep as Loose).off : null, note = off && off.av === viewerState.AV && threadsPanelState.TL.open === off.id && threadsPanelState.TL.threads.find((x: Loose) => x.id === off.id);
      const spot = note && (avStep as Loose).where(note);
      if (spot && spot.file === viewerState.TS.path && (spot.vh === null || spot.vh === viewerState.TS.hash)) (avStep as Loose).sent = { av: viewerState.AV, file: spot.file, vh: viewerState.TS.hash, load: true, until: Date.now() + 3000, scroll: note.id };
      (avFreshFrame('av-frame') as Loose).src = to;
    }
    function seen(fp: Loose) {
      if (!viewerState.TS.fp) { viewerState.TS.fp = viewerState.TS.fpNow = fp; return; }
      if (fp === viewerState.TS.fp) return;
      reload();
      viewerState.TS.fp = viewerState.TS.fpNow = fp;
      avHint();
    }
    // gone: the words and a link to main's version, which a plain click shows here, in place (no route,
    // so kit-141's close still closes); the frame keeps what it last loaded
    function gone() {
      (viewerState.TS as Loose).fpGone = true;
      const { slug } = viewerState.TS, n = $('av-note'), a = document.createElement('a');
      a.href = viewer() ? artViewer(slug, 'main') : `#artifact/main/${encodeURIComponent(slug)}`;
      a.textContent = "see main's version";
      a.addEventListener('click', (e: Loose) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const arts = (shell.DATA as Loose)?.library?.artifacts ?? [];
        const mainFp = arts.find((x: Loose) => x.slug === slug && x.at === 'main')?.fp ?? null;
        // the dashboard's bar is drawn from its data (as avPick's); a viewer tab has none, so it keeps its title
        showArtifact(slug, 'main', { ...(viewer() ? { title: $('av-title')!.textContent } : {}), fp: mainFp, mainFp });
      });
      n!.replaceChildren('This draft was landed or removed: ', a);
      n!.hidden = false;
    }
    async function ask() {
      if (!due()) return;
      const { slug, at, fpSerial } = (viewerState.TS as Loose);
      inFlight = true;
      const stop = new AbortController();
      const late = setTimeout(() => stop.abort(), 5000);
      try {
        const r = await fetch(`/api/artifact-fp?${new URLSearchParams({ slug, at })}`, { signal: stop.signal });
        if (viewerState.TS.kind !== 'artifact' || (viewerState.TS as Loose).fpSerial !== fpSerial) return;
        if (r.status === 404) return void gone();
        if (!r.ok) return;
        const j = await r.json();
        if (viewerState.TS.kind !== 'artifact' || (viewerState.TS as Loose).fpSerial !== fpSerial) return;
        if (typeof j?.fp === 'string' && j.fp.length >= 1 && j.fp.length <= 128) seen(j.fp);
      } catch {} finally { clearTimeout(late); inFlight = false; }
    }
    setInterval(ask, 2000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ask(); });
    // reload is main's too: avFpSeen keeps the owner's place with it (kit-753)
    return { serial: () => ++serial, draft, reload };
  })();
  // a preview offered after this page loaded is outside its policy: the lens's frame is refused, and the bar says what to do.
  // Only a refusal of the lens itself says so (what the app's own frames are denied is the app's business).
  document.addEventListener('securitypolicyviolation', (e: Loose) => {
    if (viewerState.TS.kind !== 'preview' || !String(e.violatedDirective).startsWith('frame-src')) return;
    // the blocked address's origin must be the lens's exactly: a longer port (:48011) shares its prefix
    try { if (new URL(e.blockedURI).origin !== new URL(($('pv-frame')!.getAttribute('src') as Loose), location.href).origin) return; } catch { return; }
    flash({ key: `viewer:${viewerState.TS.name}`, tone: 'warning', clears: 'fix', at: 'viewer', text: 'Reload to view this preview', action: { label: 'Reload', run: () => location.reload() } });
  });
  $('av-close')!.addEventListener('click', leaveArtifact);
  $('av-reload')!.addEventListener('click', () => {
    const f = tsFrame(), src = (f as Loose).getAttribute('src');
    if (!src) return;
    (f as Loose).removeAttribute('src');
    (f as Loose).src = src;
    // the frame now loads the latest seen
    if (viewerState.TS.kind === 'artifact') { if (viewerState.TS.fpNow) viewerState.TS.fp = viewerState.TS.fpNow; if (viewerState.TS.mainFpNow) viewerState.TS.mainFp = viewerState.TS.mainFpNow; avHint(); }
  });
  // kit-1086: the notes' 17 load statements (index.html 7428-7913), here in index.html's order (ruling m-20261129-140605769)
  bootViewerNotes();
  // a question's link to a changed artifact says so in the viewer's header
  document.addEventListener('click', (e: Loose) => { const a = e.target.closest?.('a[data-av-note]'); if (a) AV_NOTE = a.dataset.avNote || null; });
  // A record card (data-open: a Board, incident, goal, Loop or Sensors card, a Progress row) opens its
  // sidepeek when clicked anywhere on it (Enter on it when focused: the one Enter handler, by effWaste).
  // A link, a control, its ⋯ menu (summary, details) or the correct form inside it keeps its own click;
  // a Shift, Ctrl, Meta or Alt click, a pinned thread layer and a text being selected are the owner's own.
  document.addEventListener('click', (e: Loose) => {
    const card = e.target.closest?.('[data-open]');
    if (!card || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || threadsPanelState.TL.pin) return;
    const inner = e.target.closest('a, button, input, select, textarea, label, summary, details, [data-correct-form], .untrusted');
    if (inner && inner !== card && card.contains(inner)) return;
    if (String(window.getSelection?.() ?? '')) return;
    location.hash = card.dataset.open;
  });
  // A card's ⋯ menu: Open in side peek opens its record's peek, and the menu closes.
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('[data-menu-open]');
    if (!b) return;
    const v = b.dataset.menuOpen, i = v.indexOf('/');
    b.closest('details')?.removeAttribute('open');
    location.hash = peekFor(v.slice(0, i), v.slice(i + 1));
  });
}
