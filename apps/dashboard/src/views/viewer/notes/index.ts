// kit-1086: the viewer's notes (index.html 7233-7914 at 9ade9955), statement for statement: the version's notes, Hand
// over, the stepper and its guard, Show me, the picture and the reminder with the close ask. Its only changes are
// `export ` before each top-level declaration, the types, the reads of state through its objects (viewerState,
// viewerNotesState, threadState, threadsPanelState, shell) and viewer() for VIEWER; tNoteState is src/lib's, and the
// 17 load statements are bootViewerNotes()'s body (spec, The design).
// kit-1469: kit-939's note rounds (5c67dd9b, index.html:9780-10055 and the note-rounds region :10150-10385): avNotes'
// round order, Hand over's "on main", the stepper in the round in focus, the round card's controls held as decisions,
// and the region after avStep (its two window statements are bootNoteRounds(), run by bootViewerNotes()).
import { VIEW_WRITES } from '../../../lib/shell-view-only';
import { TH_MARK, thAgo } from '../../../lib/threads-panel-rules';
import { tNoteState } from '../../../lib/viewer-notes';
import { expose } from '../../../shared/compat';
import { compoundBox, drawPills, filesWords, putAttach, seenHash, sendable, takeAttach } from '../../attachments';
import { press, route, typingIn } from '../../data';
import { lsGet, lsSet } from '../../review';
import { esc, viewToast } from '../../shell';
import { $ } from '../../shell/page';
import { shell, viewer } from '../../shell/state';
import { sendKey, tState, tlDraw, tsFrame, tsOn } from '../../thread';
import { threadState } from '../../thread/state';
import { tBytes, tFrameOn, tKey, tPendingTurn, tPins } from '../../threads-core';
import { threadsCoreState } from '../../threads-core/state';
import { tHad, tlClose, tlGoTo, tlOpen, tlRefresh, tlRelay } from '../../threads-panel';
import { threadsPanelState } from '../../threads-panel/state';
import { artHref, ticketMap } from '../../words';
import { artSrc, artViewer, leaveArtifact } from '../stage';
import { viewerState } from '../state';
import { viewerNotesState } from './state';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


export { tNoteState } from '../../../lib/viewer-notes';

// ---- notes on an artifact, in its viewer (kit-145): the version's notes, Hand over, the stepper ----
// One note's state, from what the threads read says of it (kit-143's fields) and nothing else: to check,
// with a session, or open; a resolved thread is no note.
// kit-1086: tNoteState: src/lib/viewer-notes.ts holds it (imported and re-exported above) (index.html:7236)
// The shown version's open notes, as their pins are numbered: those placed on it; on main also a published
// tree's, and a worktree's the Library lists no more; and on any version the notes to check whose change is
// there (Show me opens it). Fields of kit-143's rows only: nothing here is worked out from the log.
export function avNotes() {
  if (!viewerState.AV || viewerState.AV.preview || viewerState.TS.kind !== 'artifact') return [];
  const listed = (shell.DATA as Loose)?.library?.artifacts ?? null;
  // a published tree is main's version (kit-938): its notes are main's set, as main's are its
  const main = viewerState.AV.at === 'main' || String(viewerState.AV.at).startsWith('tree:');
  const here = (s: Loose, t: Loose) => (tNoteState(t) === 'check' && t.source?.slug === viewerState.AV.slug && t.source.at === viewerState.AV.at)
    || (s.slug === viewerState.AV.slug && (s.at === viewerState.AV.at || (main && (s.at === 'main' || String(s.at).startsWith('tree:') || (!!listed && !String(s.at).startsWith('origin:') && !listed.some((a: Loose) => a.slug === s.slug && a.at === s.at))))));
  // by round (its place on its version), then by pin (kit-939); a note in no round (a canvas note) after them, in
  // the dock's pin order, as before rounds
  const at = new Map(tPins(threadsPanelState.TL.threads).flatMap((g: Loose) => g.ids).map((id: Loose, i: Loose) => [id, i]));
  const ord = (t: Loose) => { const r = nrOf(t); return r ? [nrPlace(r), r.pin.get(t.id)] : [Infinity, at.get(t.id) ?? Infinity]; };
  const cmp = (x: Loose, y: Loose) => (x === y ? 0 : x < y ? -1 : 1);
  return threadsPanelState.TL.threads.filter((t: Loose) => t.subject?.kind === 'artifact' && tNoteState(t) !== 'resolved' && here(t.subject, t))
    .map((t: Loose) => [t, ord(t)]).sort((a: Loose, b: Loose) => cmp(a[1][0], b[1][0]) || cmp(a[1][1], b[1][1])).map(([t]: Loose) => t);
}
// what the bar says of Hand over: cut where there is no room, whole in its title
// (for: how long, when it isn't until the next)
avNotes.say = (words: Loose, ms: Loose) => {
  clearTimeout((avNotes as Loose).said);
  $('e-avn')!.textContent = words;
  $('e-avn')!.title = words;
  if (ms) { const t = setTimeout(() => { if ((avNotes as Loose).said === t) (avNotes as Loose).say(''); }, ms); (avNotes as Loose).said = t; } else (avNotes as Loose).said = null;
};
// The bar's group drawn from them: the stepper, Hand over (N open notes; none, no button) and who has the rest.
// A hand-over just answered is believed until a read shows it (or 10 s have gone): the notes it took are with
// that session. What was said of a version goes when another is shown.
avNotes.draw = () => {
  const notes = avNotes();
  // what a step said of its card, and the picture go with the card, the version, the viewer
  if ((avStep as Loose).off && ((avStep as Loose).off.av !== viewerState.AV || threadsPanelState.TL.open !== (avStep as Loose).off.id)) (avStep as Loose).off = null;
  if (!viewerState.AV || viewerState.AV.preview || viewerState.TS.kind !== 'artifact') tShot.close(false);
  if ((avNotes as Loose).av !== viewerState.AV) { (avNotes as Loose).av = viewerState.AV; (avNotes as Loose).say(''); }
  // the ask was of the version it was raised on (kit-937): another one shown, or none, takes it away
  if (viewerNotesState.AV_REMIND.asked && viewerNotesState.AV_REMIND.asked.av !== viewerState.AV) viewerNotesState.AV_REMIND.askHide();
  const said = viewerState.AV?.handed;
  if (said && (Date.now() > said.until || notes.some((t: Loose) => said.ids.includes(t.id) && tNoteState(t) !== 'open'))) viewerState.AV.handed = null;
  const given = viewerState.AV?.handed?.ids ?? [];
  const open = notes.filter((t: Loose) => tNoteState(t) === 'open' && !given.includes(t.id));
  const withs = notes.find((t: Loose) => tNoteState(t) === 'with');
  const words = viewerState.AV?.handed?.words ?? (withs ? `With ${withs.with ?? withs.handed?.to}` : '');
  $('av-notes')!.hidden = !notes.length;
  $('av-handover')!.hidden = !open.length;
  // on a published tree it hands main's whole set, and says so (kit-938 ruling d-20261210-133556845)
  const label = `Hand over (${open.length})${String(viewerState.AV?.at).startsWith('tree:') ? ' on main' : ''}`;
  if ($('av-handover')!.textContent !== label) $('av-handover')!.textContent = label;
  $('av-with')!.hidden = !words;
  if ($('av-with')!.textContent !== words) { $('av-with')!.textContent = words; $('av-with')!.title = words; }
  avStep.draw(notes);
  nrDraw();
};
// Hand over: the version's open notes to the session the server picks (kit-144). One request at a time (press
// would queue a second behind the first), and its answer written only while that version is still shown.
// opts ({slug, at, done}: the reminder's press, kit-148): that version's, its reply or {error} handed to done,
// neither AV nor the bar touched. Any hand-over that succeeds ends that artifact's reminder hold.
export async function avHandOver(opts: Loose) {
  // where a hand-over no pane took waits: one line for every press that says so (the bar's, kit-148's reminder's)
  const typedLine = (out: Loose) => (!(out?.count > 0) || out.typed !== false ? ''
    : out.nobody === true ? `Not typed: neither ${out.to} nor the supervisor has a pane. It waits in their messages until one of them is back.`
      : out.to === 'supervisor' ? 'Not typed: the supervisor has no pane. It waits in its messages until it reads them.'
        : `Not typed: ${out.to} has no pane. It waits in its messages until ${out.to} or the supervisor reads it.`);
  if (opts) {
    const { slug, at, done } = opts;
    return press('avn', {
      saved: false,
      build: () => ({ action: 'artifact-handoff', body: { slug, at } }),
      onOk: (out: Loose) => { viewerNotesState.AV_REMIND.held.delete(slug); done(out, typedLine(out)); tlRefresh(); },
      onError: (error: Loose) => done({ error }),
    });
  }
  const av = viewerState.AV;
  if (!av || av.preview || av.notesBusy) return;
  const ids = avNotes().filter((t: Loose) => tNoteState(t) === 'open').map((t: Loose) => t.id);
  if (!ids.length) return;
  av.notesBusy = true;
  const say = (words: Loose, gone: Loose) => { if (viewerState.AV === av) { av.handed = { words, ids: gone, until: Date.now() + 10000 }; avNotes.draw(); setTimeout(avNotes.draw, 10050); } };
  try {
    await press('avn', {
      saved: false,
      build: () => ({ action: 'artifact-handoff', body: { slug: av.slug, at: av.at } }),
      apply: () => { (avNotes as Loose).say(''); av.handed = null; },
      onOk: (out: Loose) => {
        viewerNotesState.AV_REMIND.held.delete(av.slug);
        if (out.count > 0) say(`With ${out.to}`, ids); else say('Nothing to hand over', []);
        if (viewerState.AV === av && typedLine(out)) avNotes.say(typedLine(out), 10000);
        tlRefresh();
      },
      // a refusal too is said only of the version it was pressed on
      onError: (error: Loose) => { if (viewerState.AV === av) (avNotes as Loose).say(`Not saved: ${error}`); },
    });
  } finally { av.notesBusy = false; }
}
/* avStep start */
// The stepper: one note back (-1) or on (1) in the filter's list, from the note a step is on its way to, else
// the open card's, else from the list's end. want: the step (or Show me) under way: its note, whether it came from
// a version gone (the card says main is shown), what was open when it began (the owner moving on drops it), and
// sent: where the frame was last sent, until its lens says it is there.
export function avStep(by: Loose) {
  // under the picture nothing steps
  if (document.getElementById('av-shot')) return;
  const list = avStep.list();
  if (!list.length) return;
  // (a step under way counts until the owner opens something else)
  const i = list.findIndex((t: Loose) => t.id === ((avStep as Loose).want && threadsPanelState.TL.open === (avStep as Loose).want.open ? (avStep as Loose).want.id : threadsPanelState.TL.open));
  avStep.to(i < 0 ? (by > 0 ? list[0] : list[list.length - 1]) : list[(i + by + list.length) % list.length]);
}
// To check, Open or All: as kept in this browser (on this page, where storage refuses), else To check once any note is.
avStep.filter = (notes: Loose = avNotes()) => {
  const kept = (avStep as Loose).chosen ?? lsGet('devteam.notes.filter');
  return ['check', 'open', 'all'].includes(kept) ? kept : notes.some((t: Loose) => tNoteState(t) === 'check') ? 'check' : 'open';
};
avStep.list = (notes: Loose = avNotes()) => {
  // the round in focus only (kit-939)
  const k = notes.length ? nrFocus(notes) : null;
  if (k) notes = notes.filter((t: Loose) => nrKey(t) === k);
  const f = avStep.filter(notes);
  return notes.filter((t: Loose) => f === 'all' || (tNoteState(t) === 'check') === (f === 'check'));
};
avStep.draw = (notes: Loose) => {
  const list = avStep.list(notes), i = list.findIndex((t: Loose) => t.id === threadsPanelState.TL.open), words = `${i < 0 ? '–' : i + 1} / ${list.length}`;
  if ($('av-stepn')!.textContent !== words) $('av-stepn')!.textContent = words;
  const f = avStep.filter(notes);
  if (($('av-filter') as Loose)!.value !== f && document.activeElement !== $('av-filter')) ($('av-filter') as Loose)!.value = f;
  for (const id of ['av-prev', 'av-next']) ($(id) as Loose)!.disabled = !list.length;
};
// Where a note is: its file, and the view it was placed on. A spot with no element keeps its view in its path;
// an element's note, in the frame the owner saw; one with no frame says nothing of it (null: left as it is).
avStep.where = (t: Loose) => {
  const p = t.subject.path || 'index.html', i = p.indexOf('#'), seen = typeof t.frame?.hash === 'string' ? t.frame.hash : null;
  // a spot's path with no view is its page's plain view when the frame it was made in had none, else it says nothing
  const spot = i >= 0 && p.length > i + 1 ? p.slice(i) : seen === '' ? '' : null;
  return { file: (i < 0 ? p : p.slice(0, i)) || 'index.html', vh: t.subject.anchor?.selector ? seen : spot };
};
avStep.to = (t: Loose, { gone = false, opening = false }: Loose = {}) => {
  (avStep as Loose).off = null;
  // a move whose page never said it came is no one's any more
  if ((avStep as Loose).sent && viewerState.TS.ready && Date.now() >= (avStep as Loose).sent.until) (avStep as Loose).sent = null;
  const want = (avStep as Loose).want = { id: t.id, gone, av: viewerState.AV, open: threadsPanelState.TL.open, draft: threadsPanelState.TL.draft };
  // Show me's open is already loading the note's page; what the route opens as it ends is its own, not the owner's
  if (opening) { (avStep as Loose).sent = { av: viewerState.AV, ...avStep.where(t), load: true, until: Date.now() + 3000 }; setTimeout(() => { want.open = threadsPanelState.TL.open; want.draft = threadsPanelState.TL.draft; }, 0); }
  // a page whose lens never says it is there (an older one, one that changes its own hash, a slow one): the card all the same
  clearTimeout((avStep as Loose).timer);
  (avStep as Loose).timer = setTimeout(() => { if ((avStep as Loose).want === want) avStep.land('late'); }, 3000);
  avStep.land();
};
// The step under way carried on, as often as the lens says something (from 'ready' or 'nav'): the frame sent where
// the note is, once (only if it isn't there and isn't on its way there: another file loads, another view of this
// one goes without a load, a page with a view goes back to its plain file by loading it), then, once it is there,
// scrolled to and its card opened. Late (3 s), the card opens anyway: the step is over, and a page still on its
// way is scrolled when it comes, if that card is still the open one.
avStep.land = (from: Loose = '') => {
  const is = (d: Loose) => viewerState.TS.ready && viewerState.TS.path === d.file && (d.vh === null || viewerState.TS.hash === d.vh);
  // tsPost, the page's global, as index.html calls it: expose() registers it (thread's client) and a test may wrap
  // it (artifact-notes-viewer's stub records each lens order, A4, A5, A8e, A12b), as trust.ts calls tlStart (kit-1103)
  const scroll = (t: Loose) => { const { selector, tag, text, rect } = t.subject.anchor ?? {}; if (selector) (window as Loose).tsPost({ type: 'scroll-to', anchor: { selector, tag, text, rect } }); };
  // where the frame was sent, until its lens says so (a page loaded for it has come, whatever view it then shows);
  // what the page being left says is none of it
  let sent = (avStep as Loose).sent, came: Loose = null;
  if (sent && sent.av !== viewerState.AV) sent = null;
  else if (sent && ((from === 'nav' && is(sent)) || (from === 'ready' && viewerState.TS.path === sent.file && (sent.load || is(sent))))) { came = sent; sent = null; }
  (avStep as Loose).sent = sent;
  const then = came?.scroll && threadsPanelState.TL.open === came.scroll && threadsPanelState.TL.threads.find((x: Loose) => x.id === came.scroll);
  if (then) scroll(then);
  const want = (avStep as Loose).want;
  if (!want) return;
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === want.id), on = document.activeElement;
  // the owner has moved on since: another card, a new note, pin mode, words in the card, the picture
  const left = threadsPanelState.TL.open !== want.open || threadsPanelState.TL.draft !== want.draft || threadsPanelState.TL.pin || document.getElementById('av-shot') || (on?.closest?.('#tl-card') && typingIn(on));
  if (!t || want.av !== viewerState.AV || viewerState.TS.kind !== 'artifact' || left) { (avStep as Loose).want = null; return; }
  const to = avStep.where(t), late = from === 'late';
  const same = (d: Loose) => !!d && d.file === to.file && (to.vh === null || d.vh === to.vh);
  const there = same(came) || (!sent && is(to));
  if (!there && !same(sent) && (viewerState.TS.ready || late)) {
    const go = viewerState.TS.ready && viewerState.TS.path === to.file && !!to.vh && !sent?.load, f = tsFrame(), page = artSrc(viewerState.AV.slug, viewerState.AV.at) + to.file, src = page + (to.vh ?? '');
    (avStep as Loose).sent = { av: viewerState.AV, ...to, load: !go, until: Date.now() + 3000 };
    if (go) (window as Loose).tsPost({ type: 'go', hash: to.vh });
    // (a page not ready yet that is this file already is left to come, whatever its view)
    else if (viewerState.TS.ready || ((f as Loose).getAttribute('src') ?? '').split('#')[0].replace(/\/$/, '/index.html') !== page) {
      // opened: without the view, so a live reload puts back the view the lens names (kit-142)
      (f as Loose).dataset.opened = page;
      (f as Loose).src = src;
    }
  }
  if (!there && !late) return;
  (avStep as Loose).want = null;
  if (there) scroll(t); else if ((avStep as Loose).sent) (avStep as Loose).sent.scroll = t.id;
  // by a step: placed at the stage's top right when the note has no pin there, and (gone) what version this is
  (avStep as Loose).off = { id: t.id, gone: want.gone, av: viewerState.AV };
  // opened under the owner's hand, so Resolve waits its second again
  avStep.forget();
  tlOpen(t.id, false);
};
// A step asked by the page's lens: at most one a frame, however many it says
avStep.soon = (by: Loose) => { (avStep as Loose).due ??= requestAnimationFrame(() => { (avStep as Loose).due = null; avStep(by); }); };
// A note a step opened whose element the lens says isn't showing on this view.
avStep.unseen = (t: Loose) => {
  if (!t || (avStep as Loose).off?.id !== t.id || !tsOn() || !viewerState.TS.ready) return false;
  if (!tFrameOn(t.subject, viewerState.TS)) return true;
  return !!t.subject.anchor?.selector && viewerState.TS.rects.get(viewerState.TS.keyOf.get(tKey(t.subject)))?.rect === null;
};
// --- what a framed page can't do (kit-145): make a press of the owner's count that they didn't aim ---------------
// A page can open, move, redraw, uncover or close things, through its lens or not. So a pointer press on a control
// that records the owner's decision (what VIEW_WRITES names, in the card or the viewer's bar) counts only if that
// control has sat in the same box, uncovered, for ASK_ARM_MS when the pointer goes down, and still does at the click,
// whatever moved it. Keys count at once: a page can't press one here.
// seen: each control by its deed, with its box and since when; last: the last sample; down: the deed pressed, settled.
avStep.press = { seen: new Map(), last: 0, on: false, down: null, closed: -Infinity, closedHidden: false, placed: null };
avStep.up = () => !$('artifact-view')!.hidden;
// The reminder's Hand over (kit-148): it comes up as the viewer closes, which a page can bring about, so it is a
// decision held like the rest, while its card shows, stage or none. (Its I'll come back commits nothing: free.)
// The ask's Hand over and close (kit-937) the same: a frame Escape, which a page can post, raises the ask.
avStep.REMIND = '#av-remind:not([hidden]) #av-remind-hand, #av-ask:not([hidden]) #av-ask-hand';
avStep.reminds = () => !!document.querySelector(avStep.REMIND);
// The decisions: not a field, a link, or Send of plain words (Send on a resolved thread reopens it)
avStep.decides = (el: Loose) => {
  const c = el?.closest?.(VIEW_WRITES) || el?.closest?.(avStep.REMIND) || el?.closest?.('#nr-card [data-nr-accept], #nr-card [data-nr-send]');
  if (!c || c.matches('textarea, input, a') || c.closest('.dropbox')) return null;
  if (c.matches('[data-tl-send]') && threadsPanelState.TL.threads.find((t: Loose) => t.id === threadsPanelState.TL.open)?.status !== 'resolved') return null;
  if (c.matches('[data-nr-send]') && threadsPanelState.TL.threads.find((t: Loose) => t.id === c.dataset.nrSend)?.status !== 'resolved') return null;
  return c;
};
// In scope: with a stage up, the card's and the bar's; with none, a to-check block's Resolve (no page to move the rest);
// either way, the reminder's Hand over while it shows
avStep.held = (el: Loose) => {
  const c = avStep.decides(el);
  if (!c) return null;
  if (c.matches('[data-tl-accept]') && c.closest('.tl-addr')) return c;
  if (c.matches('#nr-card [data-nr-accept], #nr-card [data-nr-send]')) return c;
  if (c.matches(avStep.REMIND)) return c;
  return avStep.up() && c.closest('#tl-card, .av-bar') ? c : null;
};
// The deed a control is, whatever its node: what it carries, the thread, the mark, the question, the ask, the stage
avStep.deed = (c: Loose) => {
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open), q = c.closest('[data-qcard]')?.dataset.qcard;
  return JSON.stringify([c.id, c.tagName, c.textContent.trim(), { ...c.dataset }, threadsPanelState.TL.open, t?.status, c.closest('.tl-addr')?.dataset.for ?? t?.ready?.at,
    q, q && seenHash(q), c.matches('[data-ask-option], [data-ask-esc]') ? threadState.ASK.q?.digest : null, viewerState.TS.kind, viewerState.TS.slug, viewerState.TS.at, viewerState.TS.name]);
};
// Whether the middle of the part of it its scrollers show is its own
avStep.bare = (c: Loose, r: Loose) => {
  let { left, top, right, bottom } = r;
  for (let p = c.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const o = getComputedStyle(p);
    if (o.overflowX === 'visible' && o.overflowY === 'visible') continue;
    const b = p.getBoundingClientRect();
    left = Math.max(left, b.left); top = Math.max(top, b.top); right = Math.min(right, b.right); bottom = Math.min(bottom, b.bottom);
  }
  // (the layout's window: innerWidth is the zoomed part of it on a phone)
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  left = Math.max(left, 0); top = Math.max(top, 0); right = Math.min(right, w); bottom = Math.min(bottom, h);
  return right > left && bottom > top && c.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
};
avStep.sample = () => {
  const P = avStep.press, now = performance.now(), was = P.seen, next = new Map(), count = new Map();
  // frames that stopped: what stood before them says nothing of now
  if (now - P.last > 250) was.clear();
  P.last = now;
  const roots = `${avStep.up() ? '#tl-card, .av-bar, #av-ask:not([hidden]), #nr-card:not([hidden])' : '#tl-card .tl-addr'}, #av-remind:not([hidden])`;
  for (const root of document.querySelectorAll(roots)) for (const el of root.querySelectorAll(`${VIEW_WRITES}, #av-remind-hand, #av-ask-hand, [data-nr-accept], [data-nr-send]`)) {
    if (avStep.held(el) !== el) continue;
    const key = avStep.deed(el), n = count.get(key) ?? 0, k = `${n} ${key}`;
    count.set(key, n + 1);
    const r = el.getBoundingClientRect(), bare = r.width > 0 && avStep.bare(el, r), p = was.get(k);
    // against the box it settled in, so it can't creep
    const same = p && bare && p.bare && ['left', 'top', 'width', 'height'].every((x: Loose) => Math.abs(p.box[x] - (r as Loose)[x]) <= 0.5);
    const rec = { el, bare, box: same ? p.box : { left: r.left, top: r.top, width: r.width, height: r.height }, since: same ? p.since : now };
    next.set(k, rec);
    if ((el.matches('[data-tl-accept]') && el.closest('.tl-addr')) || el.matches('[data-nr-accept]')) {
      const wait = !avStep.settled(rec);
      el.classList.toggle('waiting', wait);
      const title = wait ? 'Read it first' : '';
      if ((el as Loose).title !== title) (el as Loose).title = title;
    }
  }
  P.seen = next;
  if (document.getElementById('tl-card')?.hidden) P.placed = null;
};
avStep.settled = (rec: Loose) => !!rec && rec.bare && performance.now() - rec.since >= threadState.ASK_ARM_MS;
// The deed (and its order) of a control that has settled, else null
avStep.ready = (c: Loose) => { avStep.sample(); for (const [k, rec] of avStep.press.seen) if (rec.el === c) return avStep.settled(rec) ? k : null; return null; };
// Resolve's second begun again
avStep.forget = () => { for (const [k, rec] of avStep.press.seen) if (rec.el.matches('[data-tl-accept]')) avStep.press.seen.delete(k); };
avStep.watch = () => {
  const P = avStep.press;
  avStep.clear();
  if (P.on) return;
  P.on = true;
  const tick = () => {
    avStep.clear();
    const card = document.getElementById('tl-card');
    if (!avStep.up() && !(card && !card.hidden && card.querySelector('.tl-addr')) && !avStep.reminds()) { P.on = false; P.seen.clear(); return; }
    avStep.sample();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
// The card left where it is under the owner's pointer or focus, so a page that never rests can't keep it moving
avStep.stays = (t: Loose, card: Loose) => {
  const P = avStep.press, key = `${t?.id ?? ''} ${document.documentElement.clientWidth} ${document.documentElement.clientHeight}`, was = P.placed;
  P.placed = (key as Loose);
  if (!t || !avStep.up() || was !== key || !(card.matches(':hover') || card.contains(document.activeElement))) return false;
  const r = card.getBoundingClientRect();
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  return r.left >= 0 && r.top >= 0 && r.right <= w && r.bottom <= h;
};
// kit-916: while the reminder card shows, each frame of the guard's watch sets the held words and View only's
// just above it; with no card, '' hands them back to their own CSS.
avStep.clear = () => {
  const r = document.querySelector('#av-remind:not([hidden])')?.getBoundingClientRect();
  const at = r && r.height > 0 ? `${Math.round(document.documentElement.clientHeight - r.top + 8)}px` : '';
  for (const id of ['av-held', 'view-only-toast']) { const e = document.getElementById(id); if (e && e.style.bottom !== at) e.style.bottom = at; }
};
avStep.say = () => {
  let e = document.getElementById('av-held');
  if (!e) { e = document.createElement('div'); e.id = 'av-held'; e.setAttribute('role', 'status'); document.body.append(e); }
  // (empty first, so it is announced each time)
  e.textContent = '';
  requestAnimationFrame(() => { e.textContent = 'That moved just now. Press again in a second.'; });
  e.hidden = false;
  avStep.clear();
  clearTimeout((e as Loose)._hide);
  (e as Loose)._hide = setTimeout(() => { e.hidden = true; }, 4000);
};
avStep.stop = (e: Loose) => { e.preventDefault(); e.stopImmediatePropagation(); avStep.say(); };
// just after the viewer closed (a page can say Escape), nothing it bared is taken, by pointer or key
avStep.bared = () => performance.now() - avStep.press.closed < threadState.ASK_ARM_MS;
// (a person who may only look gets viewStop's own words)
avStep.looks = () => document.body.classList.contains('view-only');
/* avStep end */
/* note-rounds start */
// ---- one thread per hand-over (kit-939, log.schema.json@artifact-notes-2 from kit-938) ----
// An artifact note belongs to a round: the notes one Hand over sent (its message's id), else its version's open round
// (never handed) or the notes handed before rounds. The server says each note's round and pin (/api/threads); the page
// only groups by them: one row, one card and one count per round, and its pins numbered within it. Each note keeps its
// own thread: a reply, a Resolve or Show acts on that note alone.
// NR: the round whose card is up (open; shown once the viewer has shown it), the round last in focus, the card's HTML.
// retry: the last Send refused, { id, text, files, client }, whose id the same words and files on the same note carry again (tlSend's TL.retry);
// err: the card's refusal line, drawn with it so a redraw keeps it
export const NR = { open: null, shown: false, focus: null, html: '', pressed: null, retry: null, err: '' } as Loose;
export const NR_ORDER = { ready: 0, you: 1, wait: 2, with: 3 } as Loose;
export const NR_ID = /^m-\d{8}-\d{9}-[a-z0-9]+(-[a-z0-9]+)*$/;
// A note's version, kit-938's rule as far as the page can see it: main and a published tree are main's; any other place
// (a draft, a copy on a branch) is its own. The page can't tell a draft whose worktree is gone (main's, to the server)
// from a live one equal to main (kit-947): the Library lists neither. A gone draft's round still opens on main, as the
// viewer asks the server and opens main for a draft it no longer has.
export const nrVersion = (s: Loose) => { const at = String(s?.at ?? 'main'); return at === 'main' || at.startsWith('tree:') ? 'main' : at; };
// A note's round: m:<its hand-over's id>, else open: or before: with its slug and version; null for any other thread,
// and for a note on a canvas (kit-665: a node's, or one on an artifact the Library says is a canvas), which keeps its own
// row, page and pin
export const nrCanvas = (s: Loose) => s.anchor?.node !== undefined || (typeof shell.DATA !== 'undefined' && ((shell.DATA as Loose)?.library?.artifacts ?? []).some((a: Loose) => a.slug === s.slug && a.canvas === true));
export function nrKey(t: Loose) {
  if (t?.subject?.kind !== 'artifact' || typeof t.round !== 'string' || nrCanvas(t.subject)) return null;
  if (NR_ID.test(t.round)) return `m:${t.round}`;
  return `${t.round === 'before' ? 'before' : 'open'}:${t.subject.slug}:${nrVersion(t.subject)}`;
}
// A round's hand-over time: its id's (kit-938: the message's at, to the millisecond)
export const nrIdTime = (id: Loose) => { const m = /^m-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(\d{3})-/.exec(id); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${m[7]}Z` : null; };
// The rounds of the threads read, by key, worked out once per read: each with its notes in pin order (the server's pin;
// a note it hasn't numbered yet, one just placed, after them by when it began), each note's number, its state by the
// count rule (ready, else you, else wait, else with, over its open notes; null when all are resolved) and how many to check.
export function nrRounds(threads: Loose = threadsPanelState.TL.threads) {
  if ((nrRounds as Loose).of === threads) return (nrRounds as Loose).by;
  const by = new Map();
  for (const t of threads) {
    const key = nrKey(t);
    if (!key) continue;
    let r = by.get(key);
    if (!r) by.set(key, (r = { key, kind: key.slice(0, key.indexOf(':')), id: key.startsWith('m:') ? key.slice(2) : null, slug: t.subject.slug, version: nrVersion(t.subject), notes: [] }));
    r.notes.push(t);
  }
  for (const r of by.values()) {
    const num = (t: Loose) => (Number.isInteger(t.pin) && t.pin > 0 ? t.pin : Infinity);
    r.notes.sort((a: Loose, b: Loose) => num(a) - num(b) || String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
    r.pin = new Map();
    let top = 0;
    for (const t of r.notes) { const n = num(t) === Infinity ? top + 1 : num(t); top = Math.max(top, n); r.pin.set(t.id, n); }
    r.state = r.notes.filter((t: Loose) => t.status === 'open').map(tState).sort((a: Loose, b: Loose) => NR_ORDER[a] - NR_ORDER[b])[0] ?? null;
    r.check = r.notes.filter((t: Loose) => tNoteState(t) === 'check').length;
    r.at = r.id ? nrIdTime(r.id) : null;
  }
  Object.assign(nrRounds, { of: threads, by });
  return by;
}
export const nrOf = (t: Loose) => nrRounds().get(nrKey(t)) ?? null;
// A round's other notes in a list: no row (feedRows leaves them out of the panel's lists and counts)
export const NR_NONE = '<!-- in its round -->';
// A round's order among its version's: those handed before rounds, then each hand-over by its time, the open round last;
// its place, 1 for the first
export const nrRank = (r: Loose) => (r.kind === 'before' ? '0' : r.kind === 'm' ? `1${r.id.slice(2, 20)}` : '2');
export const nrPlace = (r: Loose) => [...nrRounds().values()].filter((x: Loose) => x.slug === r.slug && x.version === r.version).sort((a: Loose, b: Loose) => nrRank(a).localeCompare(nrRank(b))).indexOf(r) + 1;
// The note whose row stands for its round in a list of one status: of an open list a note the supervisor asks the owner
// in (its row carries the ask, D6), else the most pressing open note (the newest of those); of the resolved list, a round
// all resolved, its newest; else none (the round's row is the open list's).
export const nrAsking = (t: Loose) => (t.questions || []).some((q: Loose) => q.status === 'open');
export function nrLead(r: Loose, status: Loose) {
  if (status === 'open') return r.notes.filter((t: Loose) => t.status === 'open').sort((a: Loose, b: Loose) => nrAsking(b) - nrAsking(a) || NR_ORDER[tState(a)] - NR_ORDER[tState(b)] || String(b.activity_at).localeCompare(String(a.activity_at)))[0] ?? null;
  if (r.notes.some((t: Loose) => t.status === 'open')) return null;
  return [...r.notes].sort((a: Loose, b: Loose) => String(b.resolved_at ?? '').localeCompare(String(a.resolved_at ?? '')))[0] ?? null;
}
// Its title (the Library's, for its version, else any of the artifact's, else its slug), its pages, its state in words
export function nrTitle(r: Loose) {
  const lib = typeof shell.DATA !== 'undefined' ? (shell.DATA as Loose)?.library?.artifacts ?? [] : [];
  return (lib.find((a: Loose) => a.slug === r.slug && a.at === r.version && a.title) ?? lib.find((a: Loose) => a.slug === r.slug && a.title))?.title || r.slug;
}
export const nrFile = (t: Loose) => (t.subject.path || 'index.html').split('#')[0] || 'index.html';
export const nrPages = (r: Loose) => [...new Set(r.notes.map(nrFile))];
export const nrWith = (t: Loose) => t.with ?? t.handed?.to ?? 'the supervisor';
export function nrWords(r: Loose) {
  const live = r.notes.filter((t: Loose) => t.status === 'open');
  if (r.check) return `${r.check} to check`;
  if (live.some((t: Loose) => tNoteState(t) === 'open')) return 'Open · not handed over yet';
  const w = live.find((t: Loose) => tNoteState(t) === 'with');
  if (w) return `With ${nrWith(w)}`;
  return live.length ? (TH_MARK as Loose)[r.state][1] : 'Resolved';
}
export const nrCount = (n: Loose) => `${n} note${n === 1 ? '' : 's'}`;
// The round's one row in the Threads tab (thRow draws it for its lead note): its mark by the count rule, its pages, the
// time since its newest activity, "<title> · <N> notes" and its state in words. A press opens its card (thOpenRow). Under it,
// each note to check keeps kit-145's block on the row: its number, its picture and Show me.
export function nrRow(r: Loose, lead: Loose, feed: Loose) {
  // the feed's ask on the note that stands for it (feedThread's line): the owner's move, and the ask in place of its words
  const st = feed?.ask && r.state !== 'ready' ? 'you' : r.state;
  const words = feed?.ask ? `${feed.line} · note ${r.pin.get(lead.id)}` : nrWords(r);
  const said = feed?.ask ? TH_MARK.you[1] : words;
  const mark = !st ? '' : st === 'ready' ? `<i class="th-st ok icon-check" role="img" aria-label="${esc(said)}" title="${esc(said)}"></i>` : `<span class="th-st ${(TH_MARK as Loose)[st][0]}" role="img" aria-label="${esc(said)}" title="${esc(said)}"></span>`;
  const at = st ? r.notes.filter((t: Loose) => t.status === 'open').map((t: Loose) => String(t.activity_at)).sort().pop() : lead.resolved_at;
  const on = NR.open === r.key;
  const kind = feed ? '<span class="k k-thread">Thread</span>' : '';
  return `<li><button type="button" class="th-row nr-row${st ? ` st-${st}` : ''}${feed && !st ? ' done' : ''}${on ? ' on' : ''}"${feed ? ` data-feed="thread:${esc(lead.id)}"` : ''} data-tl-open="${esc(lead.id)}" data-nr-row="${esc(r.key)}"${on ? ' aria-current="true"' : ''}>${mark}<span class="th-s">${kind}<span class="th-where">${esc(nrPages(r).join(', '))}</span></span><span class="th-tm">${esc(thAgo(at))}</span><span class="th-w">${esc(`${nrTitle(r)} · ${nrCount(r.notes.length)}`)}</span><span class="th-last nr-words${feed?.ask ? ' nr-asks' : ''}">${esc(words)}</span></button>${r.notes.filter((t: Loose) => tNoteState(t) === 'check').map((t: Loose) => `<div class="th-check"><span class="badge">to check</span><span class="small muted">Note ${r.pin.get(t.id)}</span><span class="grow"></span>${tShot(t, true)}${(avShowMe as Loose).to(t) ? `<button type="button" class="ghost" data-tl-show="${esc(t.id)}">Show me</button>` : ''}</div>`).join('')}</li>`;
}
// The round in focus on the viewer's version: its card's, else the open card's note's, else the one last in focus while it
// has a note here, else the open round, else the newest. notes: the version's (avNotes)
export function nrFocus(notes: Loose = avNotes()) {
  const here = new Set(notes.map(nrKey));
  const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
  const k = (NR.open && here.has(NR.open) ? NR.open : null) ?? (t && nrKey(t) && t.subject.slug === viewerState.AV?.slug ? nrKey(t) : null);
  if (k) return (NR.focus = k);
  if (NR.focus && here.has(NR.focus)) return NR.focus;
  const open = viewerState.AV ? `open:${viewerState.AV.slug}:${nrVersion({ slug: viewerState.AV.slug, at: viewerState.AV.at })}` : null;
  if (open && here.has(open)) return open;
  return [...here].map((x: Loose) => nrRounds().get(x)).filter(Boolean).sort((a: Loose, b: Loose) => nrRank(b).localeCompare(nrRank(a)))[0]?.key ?? null;
}
// The pin of a note on the stage: its number in its round; another round's than the one in focus, where the view shows
// more than one, muted and <k>.<n> (k: its round's place on its version). keys: the rounds of the pins drawn.
export function nrPin(t: Loose, keys: Loose, focus: Loose) {
  const r = nrOf(t);
  if (!r) return null;
  const n = r.pin.get(t.id), muted = keys.size > 1 && r.key !== focus;
  return { muted, html: muted ? `${nrPlace(r)}.${n}` : `${n}`, label: `Note ${n} of ${r.notes.length}${muted ? `, ${r.kind === 'm' ? `handed over ${nrWhen(r)}` : r.kind === 'open' ? 'not handed over yet' : 'handed over earlier'}` : ''}` };
}
// The round's card: opened from its row or a pin's card, on the stage of its artifact at its version (the viewer opened
// there when it isn't up), never through TL.open: the one-thread card closes for it, and comes back over it.
export function nrOpen(key: Loose) {
  const r = nrRounds().get(key);
  if (!r) return;
  if (threadsPanelState.TL.open || threadsPanelState.TL.draft) tlClose();
  Object.assign(NR, { open: key, focus: key, shown: false, html: '', err: '' });
  const up = !!viewerState.AV && !viewerState.AV.preview && viewerState.AV.slug === r.slug && nrVersion({ slug: r.slug, at: viewerState.AV.at }) === r.version && !$('artifact-view')!.hidden;
  if (!up) tlGoTo({ kind: 'artifact', slug: r.slug, at: r.version });
  tlDraw();
}
export function nrClose() {
  NR.open = null;
  NR.shown = false;
  tlDraw();
}
// One item: its number, page and title, the owner's words, its state, its open asks; to check, the mark and its picture
// (kit-145, kit-147), Show me and Resolve; else Show (Answer when it asks); a reply box on every note (on a resolved one,
// its Send reopens it, under the press guard). The box is the one compound box (kit-711) keyed nr:<the note's id>, so a
// pasted or dropped file is kit-171's pill (kit-1538); its pills are drawn empty here and filled by drawPills, so the
// card's HTML never changes with a pill (nrDraw keeps the box itself across a redraw).
export function nrItem(r: Loose, t: Loose) {
  const n = r.pin.get(t.id), ns = tNoteState(t);
  const said = t.turns.filter((u: Loose) => u.by === 'owner').map((u: Loose) => `<div class="nr-tx">${esc(u.text)}</div>`).join('');
  const st = ({ open: 'Open · not handed over yet', with: `With ${nrWith(t)}`, check: 'To check', resolved: 'Resolved' } as Loose)[ns];
  const check = ns === 'check' ? (t.check === 'addressed' ? t.addressed : t.ready) : null;
  const mark = check ? `<div class="nr-mark"><div class="small muted">${t.check === 'addressed' ? `Addressed by ${esc(check.by)}` : 'Proposed by the supervisor'}</div><div class="nr-tx">${esc(t.check === 'addressed' ? check.note : check.outcome)}</div>${tShot(t)}</div>` : '';
  const asks = (t.questions || []).filter((q: Loose) => q.status === 'open').map((q: Loose) => `<div class="nr-ask small">Asks you: ${esc(q.question)}</div>`).join('');
  const show = (avShowMe as Loose).to(t) ? `<button type="button" class="ghost" data-nr-show="${esc(t.id)}">${asks ? 'Answer' : ns === 'check' ? 'Show me' : 'Show'}</button>` : '';
  const resolve = check ? `<button type="button" data-nr-accept="${esc(t.id)}" data-nr-at="${esc(check.at ?? '')}">Resolve</button>` : '';
  // resolved: its outcome, and a box whose Send reopens it (the one-thread card's resolved Send, under the press guard)
  const done = ns === 'resolved' ? `<div class="small muted">${esc(t.outcome ? `Resolved: ${t.outcome}` : 'Resolved')}</div>` : '';
  const field = `<textarea data-nr-text="${esc(t.id)}" rows="1" aria-label="Reply to note ${n}" placeholder="${ns === 'check' ? 'Not yet? Say what is still wrong' : ns === 'resolved' ? 'Reopen it: say what is still wrong' : 'Reply'}"></textarea>`;
  // a pill's markup holds no </div>, so this empties only the pills
  // Send is the box's main button: to its right, bottom-aligned (kit-711's row); Show and Resolve stay on the row under it
  const send = `<button type="button" class="ghost" data-nr-send="${esc(t.id)}">Send</button>`;
  const cbox = compoundBox({ key: `nr:${t.id}`, field, button: send }).replace(/<div class="pills">[\s\S]*?<\/div><div class="cbar">/, '<div class="pills"></div><div class="cbar">');
  const reply = `${done}${cbox}${show || resolve ? `<div class="nr-acts">${show}<span class="grow"></span>${resolve}</div>` : ''}`;
  return `<li class="nr-item" data-nr-item="${esc(t.id)}"><span class="pinchip">${n}</span><div class="nr-body"><div class="small muted">${esc(nrFile(t))} · ${esc(t.title)}</div>${said}<div class="nr-st small">${esc(st)}</div>${asks}${mark}${reply}</div></li>`;
}
// A hand-over's time, short
export const nrWhen = (r: Loose) => new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export function nrCardHtml(r: Loose) {
  const when = r.id ? `Handed over ${nrWhen(r)}` : r.kind === 'before' ? 'Handed over earlier' : 'Open · not handed over yet';
  return `<div class="nr-head"><div class="nr-h"><b class="nr-title">Notes on ${esc(nrTitle(r))}</b><div class="small muted nr-sub">${esc(`${when} · ${nrCount(r.notes.length)} · ${nrWords(r)}`)}</div></div><button type="button" class="ghost" data-nr-close aria-label="Close">×</button></div><ol class="nr-list">${r.notes.map((t: Loose) => nrItem(r, t)).join('')}</ol><div class="err" id="e-nr">${esc(NR.err)}</div>`;
}
// The card drawn on every draw of the layer (avNotes.draw): shown while its round is on the stage, gone once the viewer
// closes under it or a one-thread card opens; redrawn only when it changed and never under a press in it (NR.pressed), the words typed in
// its boxes, the focus and the caret kept. Each reply box is kept whole across the redraw (kit-1538): its file chooser
// (open or not), its paste note and its pills are the same nodes, its field taking the new one's placeholder and label.
export function nrDraw() {
  let c: Loose = document.getElementById('nr-card');
  const r = NR.open ? nrRounds().get(NR.open) ?? null : null;
  const up = !!r && !!viewerState.AV && !viewerState.AV.preview && viewerState.AV.slug === r.slug && !$('artifact-view')!.hidden;
  if (up) NR.shown = true;
  if (NR.open && (!r || threadsPanelState.TL.open || (!up && NR.shown))) { NR.open = null; NR.shown = false; }
  if (!up || !NR.open) { if (c) c.hidden = true; return; }
  if (!c) { c = document.createElement('div'); c.id = 'nr-card'; c.setAttribute('role', 'dialog'); $('av-stage')!.append(c); }
  const label = `Notes on ${nrTitle(r)}`;
  if (c.getAttribute('aria-label') !== label) c.setAttribute('aria-label', label);
  const html = nrCardHtml(r);
  if (html !== NR.html && !(NR.pressed && c.contains(NR.pressed))) {
    const kept = new Map([...c.querySelectorAll('textarea[data-nr-text]')].map((x: Loose) => [x.dataset.nrText, x.value]));
    const on: Loose = document.activeElement?.closest?.('#nr-card') ? document.activeElement : null;
    const focus = on?.dataset?.nrText ? { id: on.dataset.nrText, a: on.selectionStart, b: on.selectionEnd } : null;
    const boxes = new Map<Loose, Loose>([...c.querySelectorAll('.cbox[data-drop]')].map((b: Loose) => [b.dataset.drop, b]));
    NR.html = html;
    c.innerHTML = html;
    for (const b of c.querySelectorAll('.cbox[data-drop]')) {
      const old = boxes.get(b.dataset.drop);
      if (!old) { drawPills(b.dataset.drop); continue; }
      const nf = b.querySelector('textarea'), of = old.querySelector('textarea');
      if (nf && of) for (const a of ['placeholder', 'aria-label']) of.setAttribute(a, nf.getAttribute(a) ?? '');
      b.replaceWith(old);
    }
    for (const x of c.querySelectorAll('textarea[data-nr-text]')) if (kept.has(x.dataset.nrText)) x.value = kept.get(x.dataset.nrText);
    const back = focus && c.querySelector(`textarea[data-nr-text="${CSS.escape(focus.id)}"]`);
    if (back) { back.focus(); back.setSelectionRange(focus.a, focus.b); }
  }
  c.hidden = false;
  // its Resolve under kit-145's press guard, sampled while the card shows
  if (c.querySelector('[data-nr-accept]') || r.notes.some((t: Loose) => t.status === 'resolved')) avStep.watch();
}
// tShown, tClientId and tTooLong: index.html's three, which the one thread card uses too (kit-1758: thread.ts, and
// lib/thread-send.ts through views/thread/wire.ts)
// review 15: the newest turn a thread's view shows (the server's, never a pending one), sent with the
// owner's words as shown: what they bind to is judged against what they saw
export const tShown = (t: Loose) => { const id = (t?.turns || []).filter((u: Loose) => typeof u.id === 'string' && /^u-/.test(u.id)).pop()?.id; return id ? { shown: id } : {}; };
// fix 19: the page's id for one Send (c- and 32 hex digits), which the server keeps on the turn
export const tClientId = () => { const a = new Uint8Array(16); if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(a); else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return `c-${[...a].map((x) => x.toString(16).padStart(2, '0')).join('')}`; };
// A message past what one turn holds, in the owner's terms: how much to cut (a plain letter is one byte; an accented
// letter or emoji two to four; a quotation mark, line break or backslash takes two places in the record), and that
// the words are still in the box.
export function tTooLong(text: Loose) {
  const bytes = tBytes(text), enc = tBytes(JSON.stringify(text)) - 2;
  const cut = Math.max(bytes - threadsCoreState.T_TURN_MAX, enc - threadsCoreState.T_ENCODED_MAX);
  return `That message is too long to send: shorten it by about ${cut.toLocaleString('en-US')} characters (fewer if it has accented letters, emoji, quotation marks or line breaks, which take more room). Your text is still in the box; nothing was sent.`;
}
// A reply, Resolve or the like on one item's thread, as the one card's tlAct does it (the owner's press laid over the
// threads until a read shows it), its refusal press's one error flash and its success said by the card (no Saved toast)
export function nrAct(action: Loose, body: Loose) {
  // a reply's box: emptied once the reply is taken (its turn shows), its words back if the server refuses it
  const box = (): Loose => document.querySelector(`#nr-card textarea[data-nr-text="${CSS.escape(body.id)}"]`);
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === body.id);
  if (!t || String(t.id).startsWith('pending-')) return;
  const status = ({ 'thread-accept': 'resolved', 'thread-accept-addressed': 'resolved' } as Loose)[action] ?? null;
  // the box's files (kit-1538): the pending turn's words are what the server records (files alone: "1 file dropped", as
  // tlSend's), so it lands on the server's turn once; the pills go with the press and come back if it is refused
  const files = body.files || [], words = body.text || (files.length ? filesWords(files.length) : '');
  const fk = JSON.stringify(files.map((f: Loose) => [f?.name ?? '', f?.path ?? '', f?.bytes ?? null]));
  const p = status ? { thread: body.id, real: body.id, status, confirmed: false } : { thread: body.id, real: body.id, turn: (tPendingTurn as Loose)(words, new Date().toISOString(), files), had: tHad(t, words), confirmed: false, act: true };
  if (threadsPanelState.TL.pend.some((x: Loose) => !x.confirmed && x.thread === body.id && (status ? x.status === status : x.act && x.turn.text === words))) return;
  let taken: Loose = null;
  press(`tl:${body.id}`, {
    build: () => ({ action, body }),
    // a kept Send id is spent once its Send is on its way
    apply: () => { if (body.client) NR.retry = null; NR.err = ''; if (files.length) taken = takeAttach(`nr:${body.id}`); const b = body.text ? box() : null; if (b && b.value.trim() === body.text) b.value = ''; threadsPanelState.TL.pend.push(p); tlRelay(); tlDraw(); },
    undo: () => { threadsPanelState.TL.pend = threadsPanelState.TL.pend.filter((x: Loose) => x !== p); putAttach(`nr:${body.id}`, taken); taken = null; const b = body.text ? box() : null; if (b && !b.value.trim()) b.value = body.text; if (body.client) NR.retry = { id: body.id, text: body.text, files: fk, client: body.client }; tlRelay(); tlDraw(); },
    // a Send the server had already taken (its id's turn, written by the Send whose answer was lost) is that turn: one
    // fewer of the words before it, so it lands with that turn and is never shown twice
    onOk: (out: Loose) => { p.confirmed = true; taken = null; if ((p as Loose).turn && /(^|\n)already taken: /.test(String(out?.out ?? ''))) (p as Loose).had = Math.max(0, (p as Loose).had - 1); tlRefresh(); },
    // the server refused the Send id as used for other words: the next Send makes a new one (tlSend's onError); the
    // refusal itself is press's error flash, as tlSend's is (NR.err is only the card's own too-long line)
    onError: (error: Loose) => { if (/this Send id was already used/.test(String(error))) NR.retry = null; },
    restore: () => { if (action.startsWith('thread-accept')) tlRefresh(); },
    errId: 'nr',
    saved: false,
  });
}
// kit-1469: the region's two window statements, run once by bootViewerNotes() (after avStep's listeners, as the page)
export function bootNoteRounds() {
  // A press in the card holds its redraw until the click it is half of has landed (the layer's TL.pressed is only the
  // layer's and the pins'; the card is on the stage)
  {
    let n = 0;
    window.addEventListener('pointerdown', (e: Loose) => { n++; NR.pressed = e.target?.closest?.('#nr-card') ? e.target : null; }, true);
    for (const up of ['pointerup', 'pointercancel']) window.addEventListener(up, () => { const mine = n; setTimeout(() => { if (!NR.pressed || n !== mine) return; NR.pressed = null; nrDraw(); }, 0); }, true);
  }
  // The card's controls and a pin card's "Note n of N": their own handler, each acting on its item's thread by its id
  document.addEventListener('click', (e: Loose) => {
    const of = e.target.closest?.('#tl-c-nr');
    if (of?.dataset.nrRound) return void nrOpen(of.dataset.nrRound);
    const c = e.target.closest?.('#nr-card');
    if (!c) return;
    if (e.target.closest('[data-nr-close]')) return void nrClose();
    const show = e.target.closest('[data-nr-show]');
    if (show) { NR.open = null; NR.shown = false; return void avShowMe(show.dataset.nrShow); }
    const send = e.target.closest('[data-nr-send]'), acc = e.target.closest('[data-nr-accept]');
    if (!send && !acc) return;
    if (document.body.classList.contains('view-only')) return void viewToast();
    const id = (send ?? acc).dataset[send ? 'nrSend' : 'nrAccept'], t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id);
    if (!t) return;
    if (acc) return void nrAct(t.check === 'addressed' ? 'thread-accept-addressed' : 'thread-accept', { id, at: acc.dataset.nrAt });
    const box = c.querySelector(`textarea[data-nr-text="${CSS.escape(id)}"]`), text = box?.value.trim() ?? '';
    // the box's files go with the words, or alone (tlSend's rules, kit-1538): none while one is uploading or refused,
    // and none onto a resolved note, whose reopen takes words only
    const s = sendable(`nr:${id}`) as Loose;
    if (s.why) { NR.err = s.why; nrDraw(); return; }
    const files = s.files;
    if (t.status === 'resolved' && files.length) { NR.err = 'Files go on an open note: send your words first to reopen it, then the files.'; nrDraw(); return; }
    if (!text && !files.length) return void box?.focus();
    // the one-thread card's bounds (tlSend): the words, and the words as sent
    if (tBytes(text) > threadsCoreState.T_TURN_MAX || tBytes(JSON.stringify(text)) - 2 > threadsCoreState.T_ENCODED_MAX) { NR.err = tTooLong(text); nrDraw(); return; }
    // on a resolved note, its reopening with the words, as the one-thread card's resolved Send (tlSend; the server takes no
    // thread-say on a resolved thread)
    // the page's id for this Send, as tlSend's: the same words sent again on this note after a failure carry the same one,
    // so a Send the server took before the network failed gives back its turn instead of a second (and a reopen taken
    // so, sent again as a say once the note reads open)
    // (and the same files: the server binds the id to them too)
    const fk = JSON.stringify(files.map((f: Loose) => [f?.name ?? '', f?.path ?? '', f?.bytes ?? null]));
    const client = NR.retry && NR.retry.id === id && NR.retry.text === text && NR.retry.files === fk ? NR.retry.client : tClientId();
    nrAct(t.status === 'resolved' ? 'thread-reopen' : 'thread-say', { id, text, ...(files.length ? { files } : {}), ...tShown(t), client });
  });
  // Ctrl+Enter (Cmd+Enter on a Mac) in a note's reply box presses that note's Send, as th-keys does for every other box;
  // not through th-keys' submitOf, which is the threads layer's, and the layer holds none of the card's controls
  document.addEventListener('keydown', (e: Loose) => {
    const box = e.target.closest?.('#nr-card textarea[data-nr-text]');
    if (!box || !sendKey(e)) return;
    e.preventDefault();
    if (!e.repeat) document.querySelector<HTMLElement>(`#nr-card [data-nr-send="${CSS.escape(box.dataset.nrText)}"]`)?.click();
  });
}
/* note-rounds end */
// The note Show me is opening ({ id, gone }), for the one open that follows: no head carries it, so a reload or
// Back opens the artifact on its first page.
// kit-1086: SHOW_NOTE: viewerNotesState (./state) holds it (index.html:7605)
/* avShowMe start */
// Show me: a note to check on the copy its change is in (its source, the server's word), on its own page with its
// card open; main, saying so, when that copy is gone. The version shown already: a step.
export function avShowMe(id: Loose) {
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id);
  const go = t && avShowMe.to(t);
  if (!go) return;
  const { gone, at, slug } = go;
  if (viewerState.AV && !viewerState.AV.preview && viewerState.AV.slug === slug && viewerState.AV.at === at && !$('artifact-view')!.hidden) return void avStep.to(t, { gone });
  // a viewer tab shows one version at an address of its own
  if (viewer()) return void location.assign(artViewer(slug, at));
  const head = artHref(slug, at);
  viewerNotesState.SHOW_NOTE = { id, gone, head };
  // the head may stand already (another version picked in the bar): no hashchange comes then
  if (location.hash === head) route(); else location.hash = head;
}
// Where a note's Show me goes ({ slug, at, gone }), or null for a source that is no version's name (no button then).
avShowMe.to = (t: Loose) => {
  const gone = !t.source, at = t.source?.at ?? 'main', slug = t.source?.slug ?? t.subject?.slug;
  return t.subject?.kind === 'artifact' && (at === 'main' || /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(at)) && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug ?? '') ? { gone, at, slug } : null;
};
/* avShowMe end */
/* tShot start */
// A to-check note's picture (kit-147): its thumbnail with what it is of, or why there is none. small: a panel
// row's, the thumbnail alone. Its address is made only of a thread's id and a stamp as the kit writes them; one the
// server hasn't (tShot.missing) is said, never a broken image.
export function tShot(t: Loose, small: Loose = false) {
  const shot = t.shot;
  if (!shot) return small ? '' : `<div class="tl-shot-cap">${t.noshot === 'no-change' ? 'Nothing to picture: proposed with no change' : 'No picture (marked before pictures)'}</div>`;
  const src = tShot.src(t);
  const got = src && !tShot.gone(src);
  if (small) return got ? `<button type="button" class="ghost th-shot" data-shot-of="${esc(t.id)}" aria-label="Open the picture"><img src="${src}" width="48" alt=""></button>` : '';
  const anchor = { gone: 'The noted element is gone; this is where it was.', hidden: 'The noted element is on the page but hidden on this view; this is where it was.', changed: 'Its text has changed since the note.' };
  const sha = /^[0-9a-f]{7,64}$/.test(shot.sha ?? '') ? ` · ${shot.sha.slice(0, 7)}` : '';
  const cap = `${shot.src === 'main' ? 'From main' : `From ${esc(shot.src)}'s draft`}${sha}${shot.dirty ? ' + uncommitted changes' : ''}${Number.isFinite(shot.w) ? ` · ${shot.w}px wide` : ''}`;
  const said = Object.hasOwn(anchor, shot.anchor) ? `<div class="tl-shot-cap">${(anchor as Loose)[shot.anchor]}</div>` : '';
  if (!got) return '<div class="tl-shot-cap">Picture not on this machine</div><div class="tl-shot-cap">The mark stands; Show me still opens the spot.</div>';
  return `<button type="button" class="ghost tl-shot" data-shot-of="${esc(t.id)}" aria-label="Open the picture"><img src="${src}" width="160" alt="The noted spot"></button><div class="tl-shot-cap">${cap}</div>${said}`;
}
// The ones the server hadn't, with when each was last asked for: 30 s on, a draw asks once more, out of sight (an image
// put in the card to find out would move Resolve)
tShot.missing = new Map();
tShot.gone = (src: Loose) => {
  const at = tShot.missing.get(src);
  if (at === undefined) return false;
  if (Date.now() - at >= 30000) {
    tShot.missing.set(src, Date.now());
    const img = new Image();
    img.onload = () => { tShot.missing.delete(src); tlDraw(); };
    img.src = src;
  }
  return true;
};
tShot.src = (t: Loose, tone: Loose = 'light') => (/^t-\d{8}-\d{9}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t.id) && /^\d{8}-\d{9}$/.test(t.shot?.stamp ?? '') ? `/api/shot/${t.id}/${t.shot.stamp}-${tone}.png` : null);
// The picture full size, over the stage: X, Escape and a click outside it close it and nothing else. With no
// viewer up there is no stage to show it on: Show me first.
tShot.open = (id: Loose) => {
  const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id);
  if (!t || !tShot.src(t)) return;
  if ($('artifact-view')!.hidden) return void avShowMe(id);
  tShot.close(false);
  const el = document.createElement('div');
  el.id = 'av-shot';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'The picture');
  el.setAttribute('aria-modal', 'true');
  const tones = t.shot.dark ? '<button type="button" class="ghost av-pill" data-shot="light" aria-pressed="true">Light</button><button type="button" class="ghost av-pill" data-shot="dark" aria-pressed="false">Dark</button>' : '';
  el.innerHTML = `<div class="av-shot-in"><div class="av-shot-bar">${tones}<span class="grow"></span><button type="button" class="ghost icon-btn" data-shot-close aria-label="Close the picture"><i class="icon-x" aria-hidden="true"></i></button></div><img src="${tShot.src(t)}" alt="The noted spot"><div class="tl-shot-cap" hidden>Picture not on this machine</div></div>`;
  el.querySelector('img')!.addEventListener('error', (e: Loose) => { e.target.hidden = true; (el.querySelector('.tl-shot-cap') as Loose)!.hidden = false; });
  el.addEventListener('click', (e: Loose) => {
    const tone = e.target.closest('[data-shot]')?.dataset.shot;
    if (!tone) return;
    (el.querySelector('.tl-shot-cap') as Loose)!.hidden = true;
    el.querySelector('img')!.hidden = false;
    el.querySelector('img')!.src = (tShot.src(t, tone) as Loose);
    for (const b of el.querySelectorAll('[data-shot]')) b.setAttribute('aria-pressed', String((b as Loose).dataset.shot === tone));
  });
  $('av-stage')!.append(el);
  (tShot as Loose).of = id;
  (el.querySelector('[data-shot-close]') as Loose)!.focus();
};
tShot.close = (focus: Loose = true) => {
  const el = document.getElementById('av-shot');
  if (!el) return false;
  el.remove();
  // left behind by a viewer closed under it, it took nobody's key
  if ($('artifact-view')!.hidden) return false;
  if (focus) ((document.querySelector(`#tl-card .tl-shot[data-shot-of="${(tShot as Loose).of}"]`) ?? document.querySelector(`.th-shot[data-shot-of="${(tShot as Loose).of}"]`) as Loose))?.focus();
  return true;
};
// Tab goes round in the picture's own buttons
tShot.tab = (e: Loose) => {
  const el = document.getElementById('av-shot');
  if (!el || $('artifact-view')!.hidden) return;
  const all = [...el.querySelectorAll('button')], i = all.indexOf((document.activeElement as Loose));
  e.preventDefault();
  all[i < 0 ? (e.shiftKey ? all.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
};
/* tShot end */
/* avRemind start */
// The reminder when the viewer closes on a version with notes nobody handed over (kit-148): a card at the bottom of
// the window, Not now and Hand over. Not now holds the artifact for this page load only (nothing stored): held maps
// a slug to the ids of the notes open at each Not now, and the subject keys of those still saving (pending-…),
// added to, never replaced. Any hand-over that succeeds, the bar's or the card's, ends the slug's hold (avHandOver).
// taken: what the close the card shows took; busy: the card's press on its way; timer: its result's.
// kit-1086: AV_REMIND: viewerNotesState (./state) holds it (index.html:7724)
export const AV_REMIND_MS = 4000;
// Who Hand over sends a version's notes to, by kit-144's rule as the page sees it: a planner's draft, or a ticket's
// in the graph, that the Library lists (its worktree is there), else the supervisor. The press's reply names the real one.
// kit-1086: a type only (SWC strips it): threads-core's wire passes its arguments on as a spread, as it did to the stub
export function avRecipient(...a: Loose[]): Loose;
export function avRecipient(at: Loose) {
  const listed = ((shell.DATA as Loose)?.library?.artifacts ?? []).some((x: Loose) => x.at === at);
  return (/^plan-[a-z0-9-]+$/.test(at) || ticketMap().has(at)) && listed ? at : 'supervisor';
}
// What a close takes of the artifact it lets go of, while AV and the lens are still its own: the bar's Hand over (N),
// the version's open notes less those the bar believes just handed; their ids, and the subject keys of those still
// saving; its title and who would get them. Nothing of a preview, a dropped image or a viewer tab. The title is the
// Library's for the version, else for another of the artifact's (a draft the Library lists no more), else the bar's.
export function avRemindTake() {
  if (!viewerState.AV?.slug || viewerState.AV.preview || viewerState.AV.upload || viewer()) return null;
  const given = viewerState.AV.handed?.ids ?? [];
  const open = avNotes().filter((t: Loose) => tNoteState(t) === 'open' && !given.includes(t.id));
  const saving = (t: Loose) => String(t.id).startsWith('pending-');
  const lib = (shell.DATA as Loose)?.library?.artifacts ?? [];
  const title = (lib.find((x: Loose) => x.slug === viewerState.AV.slug && x.at === viewerState.AV.at) ?? lib.find((x: Loose) => x.slug === viewerState.AV.slug && x.title))?.title || $('av-title')!.textContent;
  return { slug: viewerState.AV.slug, at: viewerState.AV.at, title, n: open.length, ids: open.filter((t: Loose) => !saving(t)).map((t: Loose) => t.id), keys: open.filter(saving).map((t: Loose) => tKey(t.subject)), to: avRecipient(viewerState.AV.at) };
}
// The card, made on first use; never focused by the page
export function avRemindCard() {
  let c = document.getElementById('av-remind');
  if (c) return c;
  c = document.createElement('div');
  c.id = 'av-remind';
  c.hidden = true;
  c.setAttribute('role', 'status');
  c.setAttribute('aria-live', 'polite');
  c.innerHTML = '<p class="tx"></p><div class="av-remind-do"><button type="button" class="ghost" id="av-remind-later">I\'ll come back</button><button type="button" id="av-remind-hand"></button></div><span class="err" id="e-avr"></span>';
  document.body.append(c);
  return c;
}
// Shown after a close when it took open notes and one of them is not held (its id, nor its subject key). Its words
// are set as text: the title is a session's.
export function avRemindShow(taken: Loose) {
  if (!taken || !(taken.n > 0)) return;
  if (avRemindShow.held(taken)) return;
  clearTimeout(viewerNotesState.AV_REMIND.timer);
  viewerNotesState.AV_REMIND.taken = taken;
  const c = avRemindCard(), one = taken.n === 1, sup = taken.to === 'supervisor';
  c.querySelector('.tx')!.textContent = `${one ? '1 note' : `${taken.n} notes`} on ${taken.title} ${one ? 'isn\'t' : 'aren\'t'} handed over. ${sup ? 'The supervisor' : `${taken.to}, the session drawing it,`} won't start on ${one ? 'it' : 'them'} until you do.`;
  $('av-remind-hand')!.textContent = `Hand over to ${sup ? 'the supervisor' : taken.to}`;
  (c.querySelector('.av-remind-do') as Loose)!.hidden = false;
  $('e-avr')!.textContent = '';
  c.hidden = false;
  // its Hand over under kit-145's press guard while it shows (avStep.REMIND): the guard's frames run until it hides
  avStep.watch();
}
// Whether every note a close took is held (by its id, or its subject key while it saved)
avRemindShow.held = (taken: Loose) => {
  const held = viewerNotesState.AV_REMIND.held.get(taken.slug);
  const keyOf = (id: Loose) => { const t = threadsPanelState.TL.threads.find((x: Loose) => x.id === id); return t ? tKey(t.subject) : null; };
  return !!held && taken.ids.every((id: Loose) => held.ids.has(id) || held.keys.has(keyOf(id))) && taken.keys.every((k: Loose) => held.keys.has(k));
};
// The notes a close took held, for this page load (I'll come back, the card's or the ask's)
avRemindShow.hold = (t: Loose) => {
  const h = viewerNotesState.AV_REMIND.held.get(t.slug) ?? { ids: new Set(), keys: new Set() };
  for (const id of t.ids) h.ids.add(id);
  for (const k of t.keys) h.keys.add(k);
  viewerNotesState.AV_REMIND.held.set(t.slug, h);
};
// What the ask's hand-over said, shown as the card's result once the close has landed (closeArtifact): the
// bar's words ("With <session>"), and where it waits when no pane took it
avRemindShow.said = () => {
  const said = viewerNotesState.AV_REMIND.said;
  viewerNotesState.AV_REMIND.said = null;
  if (!said) return;
  clearTimeout(viewerNotesState.AV_REMIND.timer);
  viewerNotesState.AV_REMIND.taken = null;
  const c = avRemindCard();
  c.querySelector('.tx')!.textContent = said.words;
  $('e-avr')!.textContent = said.line;
  (c.querySelector('.av-remind-do') as Loose)!.hidden = true;
  c.hidden = false;
  viewerNotesState.AV_REMIND.timer = setTimeout(avRemindHide, AV_REMIND_MS);
};
export function avRemindHide() {
  clearTimeout(viewerNotesState.AV_REMIND.timer);
  viewerNotesState.AV_REMIND.taken = null;
  const c = document.getElementById('av-remind');
  if (c) c.hidden = true;
}
// The ask before a close the viewer owns (kit-937): X, the scrim, Escape (the dashboard's or the frame's), every
// path through leaveArtifact, while the bar's Hand over (N) names notes that aren't held. The viewer stays up and a
// dialog over its stage asks first, with the focus, kept inside. asked: what it was raised on ({ ...taken, av }).
viewerNotesState.AV_REMIND.asked = null;
viewerNotesState.AV_REMIND.said = null;
viewerNotesState.AV_REMIND.askBusy = false;
// answered: the owner chose to close (I'll come back, or Hand over and close that landed), so the close that follows
// asks nothing, even of a note saved or added while the ask was up; used once
viewerNotesState.AV_REMIND.answered = false;
viewerNotesState.AV_REMIND.askShow = (taken: Loose) => {
  let d = document.getElementById('av-ask');
  if (!d) {
    d = document.createElement('div');
    d.id = 'av-ask';
    d.hidden = true;
    d.setAttribute('role', 'alertdialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-labelledby', 'av-ask-h');
    d.setAttribute('aria-describedby', 'av-ask-tx');
    d.innerHTML = '<div class="av-ask-in"><h2 id="av-ask-h">Close without handing over?</h2><p id="av-ask-tx"></p><span class="err" id="e-ava"></span><div class="av-ask-do"><button type="button" class="ghost" id="av-ask-keep">Keep annotating</button><button type="button" class="ghost" id="av-ask-later">I\'ll come back</button><button type="button" id="av-ask-hand">Hand over and close</button></div></div>';
    // Escape takes it away, and nothing else (no card behind it, no close); Tab goes round in its own buttons
    d.addEventListener('keydown', (e: Loose) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return void viewerNotesState.AV_REMIND.askHide(); }
      if (e.key !== 'Tab') return;
      const all = [...d!.querySelectorAll('button')], i = all.indexOf((document.activeElement as Loose));
      e.preventDefault();
      all[i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
    });
    // the focus never leaves it while it shows (a click on its own text, a script's focus elsewhere)
    d.addEventListener('focusout', (e: Loose) => { if (viewerNotesState.AV_REMIND.asked && !d!.contains(e.relatedTarget)) requestAnimationFrame(() => { if (viewerNotesState.AV_REMIND.asked && !d!.contains(document.activeElement)) $('av-ask-keep')!.focus(); }); });
  }
  if (d.parentElement !== $('av-stage')) $('av-stage')!.append(d);
  const one = taken.n === 1, sup = taken.to === 'supervisor';
  // as text: the title is a session's
  $('av-ask-tx')!.textContent = `${one ? '1 note' : `${taken.n} notes`} on ${taken.title} ${one ? 'isn\'t' : 'aren\'t'} handed over yet. ${sup ? 'The supervisor' : `${taken.to}, the session drawing it,`} won't start on ${one ? 'it' : 'them'} until you do.`;
  $('e-ava')!.textContent = '';
  viewerNotesState.AV_REMIND.asked = { ...taken, av: viewerState.AV };
  d.hidden = false;
  $('av-ask-keep')!.focus();
  avStep.watch();
};
// Gone, the viewer as it was; the frame's next Escape asks again
viewerNotesState.AV_REMIND.askHide = () => {
  const d = document.getElementById('av-ask');
  const had = !!viewerNotesState.AV_REMIND.asked;
  viewerNotesState.AV_REMIND.asked = null;
  viewerState.AV_FRAME_ESC = false;
  if (!d || d.hidden) return;
  d.hidden = true;
  if (had && !$('artifact-view')!.hidden) $('av-close')!.focus();
};
/* avRemind end */

// kit-1086: index.html's 17 load statements (7428-7913), in its order: Hand over's and the stepper's listeners, the
// filter, the guard's observer and listeners, Show me's, the picture's, the reminder's and the ask's. bootViewer() runs
// them once, between its 4th and 5th statement, where index.html has them (ruling m-20261129-140605769)
export function bootViewerNotes() {
  // Hand over's press and the stepper's
  document.addEventListener('click', (e: Loose) => { if (e.target.closest?.('#av-handover')) (avHandOver as Loose)(); });
  document.addEventListener('click', (e: Loose) => { const b = e.target.closest?.('#av-prev, #av-next'); if (b) avStep(b.id === 'av-prev' ? -1 : 1); });
  $('av-filter')!.addEventListener('change', () => { const f = ($('av-filter') as Loose)!.value; (avStep as Loose).chosen = lsSet('devteam.notes.filter', f) ? null : f; avNotes.draw(); });
  // ArrowLeft and ArrowRight on the dashboard's own window, with the viewer up and nothing that takes them focused.
  window.addEventListener('keydown', (e: Loose) => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.defaultPrevented) return;
    if (!viewerState.AV || viewerState.AV.preview || $('artifact-view')!.hidden) return;
    const on = document.activeElement;
    if (on && on !== document.body && (typingIn(on) || on.tagName === 'SELECT' || !on.closest('#artifact-view'))) return;
    e.preventDefault();
    avStep(e.key === 'ArrowLeft' ? -1 : 1);
  });
  new MutationObserver(() => {
    const P = avStep.press;
    P.seen.clear();
    if (avStep.up()) avStep.watch();
    else { P.closed = performance.now(); P.closedHidden = document.hidden; }
  }).observe(($('artifact-view') as Loose), { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', () => {
    const P = avStep.press;
    P.seen.clear();
    if (!document.hidden && P.closedHidden) { P.closed = performance.now(); P.closedHidden = false; }
  });
  window.addEventListener('pointerdown', (e: Loose) => {
    const P = avStep.press;
    P.down = null;
    if (avStep.looks()) return;
    if (avStep.bared() && e.target.closest?.('[data-goal-grip]')) return avStep.stop(e);
    const c = avStep.held(e.target);
    if (c) P.down = avStep.ready(c);
  }, true);
  window.addEventListener('pointercancel', () => { avStep.press.down = null; }, true);
  window.addEventListener('click', (e: Loose) => {
    if (avStep.looks()) return;
    if (avStep.bared() && avStep.decides(e.target)) return avStep.stop(e);
    // no pointer: a key's, a script's or assistive tech's
    if (e.detail === 0) return;
    const c = avStep.held(e.target);
    if (!c) return;
    const P = avStep.press, down = P.down;
    P.down = null;
    if (down === null || avStep.ready(c) !== down) avStep.stop(e);
  }, true);
  window.addEventListener('keydown', (e: Loose) => {
    if (avStep.looks() || !avStep.bared()) return;
    const grip = /^Arrow(Up|Down)$/.test(e.key) && e.target.closest?.('[data-goal-grip]');
    const reopen = e.key === 'Enter' && sendKey(e) && e.target.id === 'tl-c-text' && threadsPanelState.TL.threads.find((t: Loose) => t.id === threadsPanelState.TL.open)?.status === 'resolved';
    if (grip || reopen) avStep.stop(e);
  }, true);
  bootNoteRounds();
  document.addEventListener('click', (e: Loose) => { const b = e.target.closest?.('[data-tl-show]'); if (b) avShowMe(b.dataset.tlShow); });
  // before every other listener of these (the card's and the viewer's Escape): the picture alone closes
  window.addEventListener('keydown', (e: Loose) => { if (e.key === 'Escape' && tShot.close()) { e.preventDefault(); e.stopImmediatePropagation(); } else if (e.key === 'Tab') tShot.tab(e); }, true);
  document.addEventListener('click', (e: Loose) => {
    if (document.getElementById('av-shot') && (e.target.closest('[data-shot-close]') || !e.target.closest('.av-shot-in'))) { tShot.close(); if (e.target.id === 'av-shot' || e.target.closest('[data-shot-close]')) return; }
    const pic = e.target.closest?.('.tl-shot, .th-shot');
    if (pic) tShot.open(pic.dataset.shotOf);
  });
  document.addEventListener('error', (e: Loose) => {
    if (e.target?.tagName !== 'IMG' || !e.target.closest('.tl-shot, .th-shot')) return;
    tShot.missing.set(e.target.getAttribute('src'), Date.now());
    tlDraw();
  }, true);
  // Not now: the notes it named held. Hand over: one press at a time; its result in place of the words, the buttons
  // gone, then the card goes after AV_REMIND_MS; a refusal under the buttons, which stay.
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('#av-remind-later, #av-remind-hand'), t = viewerNotesState.AV_REMIND.taken;
    if (!b || !t) return;
    if (b.id === 'av-remind-later') {
      avRemindShow.hold(t);
      avRemindHide();
      return;
    }
    // a person who may only look: View only's words, as the bar's Hand over gets them (it is not in VIEW_WRITES)
    if (document.body.classList.contains('view-only')) return void viewToast();
    if (viewerNotesState.AV_REMIND.busy) return;
    viewerNotesState.AV_REMIND.busy = true;
    $('e-avr')!.textContent = '';
    avHandOver({ slug: t.slug, at: t.at, done: (out: Loose, line: Loose = '') => {
      if (viewerNotesState.AV_REMIND.taken !== t) return;
      if (out?.error) { $('e-avr')!.textContent = `Not saved: ${out.error}`; return; }
      const c = avRemindCard();
      c.querySelector('.tx')!.textContent = out?.count > 0 ? `With ${out.to}` : 'Nothing to hand over';
      // where it waits when no pane took it: the bar's line (avHandOver), under the buttons' place
      $('e-avr')!.textContent = line;
      (c.querySelector('.av-remind-do') as Loose)!.hidden = true;
      clearTimeout(viewerNotesState.AV_REMIND.timer);
      viewerNotesState.AV_REMIND.timer = setTimeout(avRemindHide, AV_REMIND_MS);
    } }).finally(() => { viewerNotesState.AV_REMIND.busy = false; });
  });
  // A click outside it (the stage's veil around it, the viewer's bar, the page): it goes. The X and the scrim are
  // leaveArtifact's, which takes it away itself; the X's own click that raised it is one of those.
  document.addEventListener('click', (e: Loose) => {
    if (!viewerNotesState.AV_REMIND.asked || e.target.closest?.('.av-ask-in, #av-close, #scrim')) return;
    viewerNotesState.AV_REMIND.askHide();
  });
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('#av-ask-keep, #av-ask-later, #av-ask-hand'), t = viewerNotesState.AV_REMIND.asked;
    if (!b || !t) return;
    if (b.id === 'av-ask-keep') return void viewerNotesState.AV_REMIND.askHide();
    if (b.id === 'av-ask-later') { avRemindShow.hold(t); viewerNotesState.AV_REMIND.askHide(); viewerNotesState.AV_REMIND.answered = true; return void leaveArtifact(); }
    // a person who may only look: View only's words, and nothing handed over
    if (document.body.classList.contains('view-only')) return void viewToast();
    if (viewerNotesState.AV_REMIND.askBusy) return;
    viewerNotesState.AV_REMIND.askBusy = true;
    $('e-ava')!.textContent = '';
    avHandOver({ slug: t.slug, at: t.at, done: (out: Loose, line: Loose = '') => {
      if (viewerNotesState.AV_REMIND.asked !== t) return;
      if (out?.error) { $('e-ava')!.textContent = `Not saved: ${out.error}`; viewerState.AV_FRAME_ESC = false; return; }
      // the notes it took are with that session from now (the bar believes it as its own press, avNotes.draw), so
      // the close takes none of them and shows no card; the result shows once it has landed
      if (viewerState.AV === t.av) t.av.handed = { words: out?.count > 0 ? `With ${out.to}` : 'Nothing to hand over', ids: t.ids, until: Date.now() + 10000 };
      viewerNotesState.AV_REMIND.said = { words: out?.count > 0 ? `With ${out.to}` : 'Nothing to hand over', line };
      viewerNotesState.AV_REMIND.askHide();
      viewerNotesState.AV_REMIND.answered = true;
      leaveArtifact();
    } }).finally(() => { viewerNotesState.AV_REMIND.askBusy = false; });
  });
}

// kit-1086: the notes' globals (COMPAT's avShowMe and avStep; avNotes, which a test calls in the page) and the page's
// own SHOW_NOTE, the value a test writes (spec, Globals)
expose('avShowMe', avShowMe);
expose('avStep', avStep);
expose('avNotes', avNotes);
expose('nrDraw', nrDraw);
expose('nrRounds', nrRounds);
expose('nrWhen', nrWhen);
expose('nrKey', nrKey);
if (typeof window !== 'undefined') Object.defineProperty(window, 'NR', { get: () => NR, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// kit-1483 (ruling d-20261212-222133616): index.html's T_TURN_MAX and tTooLong, read-only, because the tree's
// artifact-note-rounds-viewer test reads them in the page (V11's too-long Send). Each is a page global there; here
// T_TURN_MAX is threadsCoreState's and tTooLong the private copy above, so these go when threads-core's port of the
// composer's bounds exposes its own.
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'T_TURN_MAX', { get: () => threadsCoreState.T_TURN_MAX, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
  // a getter, not expose(), which leaves the name writable
  Object.defineProperty(window, 'tTooLong', { get: () => tTooLong, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
}
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'SHOW_NOTE', { get: () => viewerNotesState.SHOW_NOTE, set: (v: Loose) => { viewerNotesState.SHOW_NOTE = v; }, configurable: false });
}
