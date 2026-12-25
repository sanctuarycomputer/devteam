// kit-1005: bootThread(), the statements index.html's thread lines run at load, in its order, which ThreadClient's
// effect runs once (APPS.md, apps-src@2: a view's module starts no work at its top level).
import { askArmed, askShown, tsHolds, tsMint } from '../../lib/thread-rules';
import { tlSend } from '../../lib/thread-send';
import { reportFailure } from '../data';
import { $ } from '../shell/page';
import { tArtPath, tLensMessage } from '../threads-core';
import { thBack, thDraw, thGo, thOpenRow, tlClose, tlCursor, tlEl, tlFloating, tlHide, tlOpen, tlOwn, tlPinMode, tlRefresh, tlShowing } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { avStep, leaveArtifact, tShot } from '../viewer';
import { viewerHead } from '../viewer/stage';
// after '../viewer': importing the notes first runs viewer/client.tsx before stage.ts (a build stopped on it)
import { tShown } from '../viewer/notes';
import { viewerState } from '../viewer/state';
import { bootThreadBar } from './bar';
import { threadState } from './state';
import { askDraw, avFrameLoad, sendKey, submitOf, tlAct, tlBytes, tlDraftSet, tlDraw, tlPins, tlResolve, tsAt, tsDrawSoon, tsFrame, tsPick, tsPost, tsRaise, tsRedraw } from './thread';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// flash, unflash and toast, the page's globals, looked up at each call (kit-1103's rule)
const win = (): Loose => window;

export function bootThread() {
  document.addEventListener('click', async (e: Loose) => {
    const b = e.target.closest?.('[data-ask-option], [data-ask-esc]');
    const digest = b?.closest('[data-ask]')?.dataset.ask;
    const q = askShown();
    // only the question this page is showing now, a second after it appeared
    if (!b || b.disabled || !digest || threadState.ASK.busy || !q || q.kind !== 'menu' || q.digest !== digest || !askArmed()) return;
    // the surface is read first: askDraw redraws the card and detaches the button
    const at = b.closest('#drawer') ? 'peek' : b.closest('#threads') ? 'threads' : 'page';
    win().unflash('ask');
    threadState.ASK.busy = true;
    askDraw();
    try {
      // Esc (kit-100 spec §2.9): exactly { digest, escape: true, token }, which kit-241's server takes only where Esc cancels
      const isEsc = b.dataset.askEsc !== undefined;
      const r = await fetch('/api/pane-answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(isEsc ? { digest, escape: true, token: q.token } : { digest, option: Number(b.dataset.askOption), token: q.token }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { threadState.ASK.sent = digest; threadState.ASK.sentAt = Date.now(); win().toast("Sent to the supervisor's terminal", { mono: isEsc ? 'Esc' : String(j.out || '').replace(/^answered: /, '') }); }
      else { win().flash({ key: 'ask', tone: 'error', clears: 'sticky', text: String(j.error || `the dashboard answered ${r.status}`), at }); reportFailure({ action: 'pane-answer', status: r.status }); }
    } catch {
      reportFailure({ action: 'pane-answer' });
      win().flash({ key: 'ask', tone: 'error', clears: 'sticky', text: 'The dashboard did not answer; look at the terminal before trying again.', at }); }
    threadState.ASK.busy = false;
    askDraw();
    // the server reads the terminal again after an answer, taken or refused: its next word is the state
    tlRefresh();
    setTimeout(tlRefresh, 2000);
  });
  document.addEventListener('input', (e: Loose) => { if (e.target.id !== 'tl-c-text') return; tlDraftSet(tlEl('tl-card')!.dataset.key, e.target.value); tlBytes(); });
  document.addEventListener('keydown', (e: Loose) => {
    // 229: the Enter that ends an IME's composition, as Safari reports it after compositionend
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    const go = submitOf(e.target);
    if (!go) return;
    // held down, the key repeats: the first press submits, the rest only keep the newline out
    if (sendKey(e)) { e.preventDefault(); if (!e.repeat) go(); }
    else if (e.ctrlKey || e.metaKey) e.preventDefault();
  });
  document.addEventListener('click', (e: Loose) => {
    const t = threadsPanelState.TL.open ? threadsPanelState.TL.threads.find((x: Loose) => x.id === threadsPanelState.TL.open) : null;
    if (e.target.closest('[data-tl-resolve]')) { threadsPanelState.TL.resolving = true; return void tlDraw(); }
    if (e.target.closest('[data-tl-resolve-cancel]')) { threadsPanelState.TL.resolving = false; return void tlDraw(); }
    if (t && e.target.closest('[data-tl-resolve-go]')) return void tlResolve(t);
    const accept = t && e.target.closest('[data-tl-accept]');
    if (accept && accept.closest('.tl-addr')) return void tlAct(t.check === 'addressed' ? 'thread-accept-addressed' : 'thread-accept', { id: t.id, at: (threadsPanelState.TL as Loose).drawnAt[t.id] });
    if (accept) return void tlAct('thread-accept', { id: t.id, at: t.ready?.at });
    if (t && e.target.closest('[data-tl-notyet]')) return void tlAct('thread-say', { id: t.id, text: 'Not yet', ...tShown(t) });
    if (t && e.target.closest('[data-tl-reopen]')) return void tlAct('thread-reopen', { id: t.id, ...tShown(t) });
    const pin = e.target.closest('[data-tl-pin]');
    if (pin) return void tlOpen(pin.dataset.tlPin, false);
    const row = e.target.closest('[data-tl-open]');
    if (row) return void thOpenRow(row.dataset.tlOpen);
    if (e.target.closest('[data-tl-back]')) return void thBack();
    // + : a draft with no subject, in the panel (in memory: the URL doesn't change), focused on its composer
    if (e.target.closest('[data-tl-new]')) {
      threadsPanelState.TL.open = null;
      threadsPanelState.TL.resolving = false;
      threadsPanelState.TL.draft = { subject: null, title: '', el: null };
      tlDraw();
      // a + pressed with the panel closed (a script's click) opens it, and the composer is focused once it shows
      if (!threadState.TH.th || threadState.TH.th === 'inbox') return void thGo({ th: 'open', t: null, focus: 'composer' });
      thDraw({ view: true });
      return void tlEl('tl-c-text')?.focus();
    }
    // at 900px and below the panel covers the page: Pin closes it first, so there is a page to point at
    if (e.target.closest('#tl-pinbtn')) { if (!threadsPanelState.TL.pin && threadState.TH.th && innerWidth <= 900) thGo({}); return void tlPinMode(!threadsPanelState.TL.pin); }
    if (e.target.closest('#th-close')) return void thGo({ focus: true });
    if (e.target.closest('[data-tl-close]')) return void tlClose();
    if (e.target.closest('[data-tl-send]')) return void tlSend();
  });
  addEventListener('resize', () => tlDraw());
  {
    let press = 0; // which press: a release timer run late, after the next press began, ends only its own press's hold
    window.addEventListener('pointerdown', (e: Loose) => { press++; threadsPanelState.TL.pressed = tlOwn(e.target) || e.target?.closest?.('#av-pins') ? e.target : null; }, true);
    // after the click this release makes; then what the press held back is drawn
    for (const up of ['pointerup', 'pointercancel']) window.addEventListener(up, () => { const mine = press; setTimeout(() => { if (!threadsPanelState.TL.pressed || press !== mine) return; threadsPanelState.TL.pressed = null; thDraw(); tlPins(); }, 0); }, true);
  }
  document.addEventListener('focusout', (e: Loose) => { if (tlOwn(e.target) || e.target?.closest?.('#av-pins')) setTimeout(() => { thDraw(); tlPins(); }, 0); }, true);
  // a section opened or closed, or the Loop's tab changed, moves what the pins sit on
  document.addEventListener('toggle', () => tlPins(), true);
  $('loop-tabs')!.addEventListener('click', () => setTimeout(tlPins, 0));
  const tsOver = $('av-over');
  // One question a frame: the newest point, at most once per animation frame (spec §4 step 2).
  tsOver!.addEventListener('pointermove', (e: Loose) => {
    if (!e.isTrusted) return;
    // the parent's own pointer events carry Shift as it is: an overlay a page's message raised (or
    // left up) goes as soon as the pointer moves without it
    if (!e.shiftKey && !threadsPanelState.TL.pin) { tsRaise(false); return; }
    viewerState.TS.last = tsAt(e);
    tlCursor(e.clientX, e.clientY);
    tsRedraw();
    if (viewerState.TS.rafPending) return;
    viewerState.TS.rafPending = true;
    requestAnimationFrame(() => { viewerState.TS.rafPending = false; const l = viewerState.TS.last; if (l && viewerState.TS.raised) tsPost({ type: 'hit', id: tsMint(l.x, l.y), x: l.x, y: l.y }); });
  });
  tsOver!.addEventListener('pointerleave', () => { viewerState.TS.last = null; viewerState.TS.hit = null; tlHide(); });
  // a press without Shift lowers the overlay at once, but is still its own: the frame never saw the
  // press, so its click can't fall through (spec §4 step 4), and the next one reaches the page
  tsOver!.addEventListener('pointerdown', (e: Loose) => { viewerState.TS.via = e.pointerType; e.preventDefault(); if (!e.shiftKey && !threadsPanelState.TL.pin) tsRaise(false); });
  tsOver!.addEventListener('pointerup', (e: Loose) => { if (e.pointerType !== 'mouse') tsPick(e); });
  tsOver!.addEventListener('click', (e: Loose) => { if (viewerState.TS.via === 'mouse') tsPick(e); else e.preventDefault(); });
  // in pin mode (and with Shift held) the wheel scrolls the framed page, under the pointer
  tsOver!.addEventListener('wheel', (e: Loose) => { e.preventDefault(); const at = tsAt(e); tsPost({ type: 'scroll-by', dx: e.deltaX, dy: e.deltaY, x: at.x, y: at.y }); }, { passive: false });
  for (const id of ['av-frame', 'pv-frame']) $(id)!.addEventListener('load', avFrameLoad);
  window.addEventListener('message', (e: Loose) => {
    if (!viewerState.TS.kind) return;
    // a preview's lens has an origin of its own: only messages from it (an artifact's is opaque, 'null')
    if (viewerState.TS.kind === 'preview' && (!viewerState.TS.origin || e.origin !== viewerState.TS.origin)) return;
    const m = tLensMessage(e, (tsFrame() as Loose)?.contentWindow, viewerState.TS.minted);
    if (!m) return;
    // a preview's app went to another route (its lens says so, or says ready on the next page): what is
    // pinned there is another set. Taken as often as it comes, drawn once a frame, so a page saying
    // routes as fast as it can costs a comparison each. A route after the first ready is the app's own move, an
    // entry in the history, counted for the close (one before it, a redirect while it loads, adds none).
    if (viewerState.TS.kind === 'preview' && (m.type === 'route' || m.type === 'ready')) {
      if (m.type === 'ready' && (m as Loose).viewport) viewerState.TS.viewport = (m as Loose).viewport;
      if (m.route !== viewerState.TS.route) { if (viewerState.TS.ready) viewerState.AV_NAVS++; viewerState.TS.route = m.route; viewerState.TS.rects.clear(); viewerState.TS.watch = ''; if (viewerState.TS.ready) tsDrawSoon(); viewerHead.soon(); }
      if (m.type === 'route') return;
    }
    if (m.type === 'errors') { if (viewerState.TS.kind === 'preview') viewerState.TS.errors = m.errors; return; }
    // the page as its lens names it (ready.path and its #hash), never the frame's src: a link in it goes elsewhere
    // and once it has, what it watches for the pins is asked of it afresh. Once a load (the frame's
    // load lets it go): a page that says ready again and again would otherwise have every one redraw
    // and ask its lens to watch again, and a loop of them would hold the owner's tab.
    if (m.type === 'ready') {
      if (viewerState.TS.ready) return;
      viewerState.TS.ready = true;
      if (viewerState.TS.kind === 'artifact') { viewerState.TS.path = tArtPath(m.path, viewerState.TS.slug); viewerState.TS.hash = m.hash ?? ''; }
      viewerState.TS.watch = ''; tsDrawSoon(); (avStep as Loose).land('ready');
      // the head says the page (kit-273); a preview a head named a route for is sent there now, once
      if (viewerState.TS.kind === 'preview' && viewerState.AV?.goTo) { const r = viewerState.AV.goTo; viewerState.AV.goTo = null; tsPost({ type: 'go', route: r }); }
      viewerHead.write();
      return;
    }
    // a move inside an artifact's page (a #hash, pushState) after its ready (one before it, a redirect
    // while it loads, is dropped: ready gives the page): another view, so another set of pins, asked of
    // the lens afresh. Taken only when it changes something, drawn once a frame, so a page saying moves
    // as fast as it can costs a comparison each. A move of the frame's own, counted for the close (kit-141).
    // A preview says its moves as route.
    if (m.type === 'nav') {
      if (viewerState.TS.kind !== 'artifact' || !viewerState.TS.ready) return;
      const path = tArtPath(m.path, viewerState.TS.slug);
      if (path === viewerState.TS.path && m.hash === viewerState.TS.hash) return;
      viewerState.AV_NAVS++; viewerState.TS.path = path; viewerState.TS.hash = (m.hash as Loose); viewerState.TS.rects.clear(); viewerState.TS.watch = ''; tsDrawSoon();
      viewerHead.soon();
      (avStep as Loose).land('nav');
      return;
    }
    // where each watched anchor is now, for only the anchors asked about (a Set: no key a page makes
    // up, constructor or __proto__ among them, is one); the pins, and an open card beside its pin,
    // follow
    if (m.type === 'rects') {
      for (const r of m.rects) if (viewerState.TS.watching.has(r.key)) viewerState.TS.rects.set(r.key, r);
      tsDrawSoon();
      return;
    }
    // a key only while the frame has the keyboard (decision 20), and never to lower the overlay: the page's own
    // scripts can say the same at any time, so a "Shift up" or an Esc from it lowers nothing while the
    // owner may be holding Shift. The overlay goes on the parent's own evidence: its pointer moving
    // or pressed without Shift, its own keyup, blur or Esc. An Esc from the frame (its keydown's message
    // only, never the keyup's, marked up) ends pin mode; else, with the overlay raised or the chip
    // showing (Shift may be held), nothing; else it closes a floating card, else the viewer (kit-141
    // spec §Approach 7). A page that fakes it can only close its own viewer, once, and only when the owner
    // isn't pointing: once one has closed it, the frame's Escapes close nothing until the next route, open or
    // frame load (AV_FRAME_ESC), so a burst of them, or an old lens's keyup without up, steps back once at most.
    if (m.type === 'key') {
      if (document.activeElement !== tsFrame()) return;
      if ((m as Loose).key === 'Escape') {
        if ((m as Loose).up) return;
        // the picture over the stage first, and only it (kit-145)
        if ((tShot as Loose).close()) return;
        if (threadsPanelState.TL.pin) tlPinMode(false);
        else if (viewerState.TS.raised || tlShowing()) {}
        else if (viewerState.AV_FRAME_ESC) {}
        else if (tlFloating()) tlClose();
        else { viewerState.AV_FRAME_ESC = true; leaveArtifact(); }
      } else if ((m as Loose).key === 'ArrowLeft' || (m as Loose).key === 'ArrowRight') {
        // the stepper's keys, told by the lens with nothing of the page focused (kit-145); a page that fakes
        // one can only step its own viewer's card
        if (!(m as Loose).up && viewerState.TS.kind === 'artifact') (avStep as Loose).soon((m as Loose).key === 'ArrowLeft' ? -1 : 1);
      } else if ((m as Loose).shift) tsRaise(true);
      return;
    }
    if (m.type === 'hit-reply') {
      // one answer a question: its id let go of as it is taken, so a page that answers it again is
      // dropped by tLensMessage and costs nothing more
      const at = viewerState.TS.minted.get(m.id);
      viewerState.TS.minted.delete(m.id);
      const hit = { anchor: tsHolds(m.anchor, at) ? m.anchor : null, n: Number(m.id.slice(1)) };
      // a click's own question is answered first; then the newest question's answer only, so a slow
      // reply to an older point never replaces it
      viewerState.TS.waiters.get(m.id)?.(hit);
      if (viewerState.TS.hit && viewerState.TS.hit.n >= hit.n) return;
      viewerState.TS.hit = hit;
      tsRedraw();
    }
  });
  // the bar's two listeners (index.html's qt-bar region, kit-714), after threads-layer's as the page adds them
  bootThreadBar();
}
