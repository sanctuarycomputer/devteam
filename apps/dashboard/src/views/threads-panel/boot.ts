// kit-1004: bootThreadsPanel(), the statements index.html's threads-panel lines run at load, in its order, which
// ThreadsPanelClient's effect runs once (APPS.md, apps-src@2: a view's module starts no work at its top level).
import { inboxTyping, tlEl, tlOwn, tlShowing } from '../../lib/threads-panel-rules';
import { threadsTabs } from '../../shared/shell/shell';
import { typingIn } from '../data';
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { bindTabBar, headFor, parseHead } from '../shell';
import { $ } from '../shell/page';
import { viewer } from '../shell/state';
import { isTermTab, termRender } from '../terminal';
import { tlDraw, tlReplace, tsOn, tsRaise } from '../thread';
import { threadState } from '../thread/state';
import { tCut, tLine } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { viewerState } from '../viewer/state';
import { inboxGo, inboxPaneHtml, panelFilter, panelTab, termBarHtml, thBack, thCurrent, thGo, thHead, thReplace, thSync, tlClose, tlHide, tlHitAt, tlPinMode, tlReplaceSoon, tlShow, tlStart } from './panel';
import { bootFeed } from './feed';
import { bootQuestion } from './question';
import { threadsPanelState } from './state';
import { TERM } from '../terminal/term';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export function bootThreadsPanel() {
  // queued, not run here: every view's boot runs in one pass of the page's effects (the shell's mount order), and this
  // listener must come after attachments' (index.html registers it later in the page: kit-1001 design-change-1,
  // ruled into kit-1004's done-whens); a microtask runs once that pass has ended, so the order is index.html's
  queueMicrotask(() => {
    window.addEventListener('keydown', (e: Loose) => {
      if (e.key === 'Escape' && (tlShowing() || threadsPanelState.TL.pin || viewerState.TS.raised)) { e.stopImmediatePropagation(); tlHide(); tsRaise(false); if (threadsPanelState.TL.pin) tlPinMode(false); }
      // a text field in the Inbox tab: the key is the field's; pin mode left (above) hides nothing typed, but no thread
      // and not the panel closes under a half-typed answer (kit-100 spec §2.7)
      else if (e.key === 'Escape' && inboxTyping(document.activeElement)) return;
      else if (e.key === 'Escape' && !!document.activeElement?.closest?.('#tl') && !tlEl('tl-card')!.hidden) { e.stopImmediatePropagation(); tlClose(); }
      // the focus in the open panel (kit-89 spec §2.9): an in-panel thread back to the list, else the panel closed,
      // whatever else is open (a peek, a floating card)
      else if (e.key === 'Escape' && threadState.TH.th && !!document.activeElement?.closest?.('#threads')) { e.stopImmediatePropagation(); if (thCurrent()) thBack(); else thGo({ focus: true }); }
      // Shift over a frame (spec §4): the parent sees the key while it has the focus, and raises the
      // overlay, so the pointer over the frame is the layer's. The lens tells it when the frame has it.
      else if (e.key === 'Shift' && tsOn() && !typingIn(document.activeElement)) tsRaise(true);
    }, true);
  });
  window.addEventListener('keyup', (e: Loose) => { if (e.key === 'Shift' && !threadsPanelState.TL.pin) { tlHide(); tsRaise(false); } }, true);
  window.addEventListener('blur', () => { if (!threadsPanelState.TL.pin) { tlHide(); tsRaise(false); } });
  // Shift shows the pin only once the pointer moves, and never over a field being typed in, so a
  // capital typed in a field doesn't summon it.
  window.addEventListener('pointermove', (e: Loose) => {
    // the parent's own pointer, anywhere, without Shift: an overlay a page's message raised goes,
    // though the pointer never crossed it
    if (e.isTrusted && viewerState.TS.raised && !e.shiftKey && !threadsPanelState.TL.pin) tsRaise(false);
    // over the stage's overlay the stage's own listeners point, in the frame's coordinates
    if (e.target?.closest?.('#av-over')) return;
    if (!(e.shiftKey || threadsPanelState.TL.pin) || (e.pointerType === 'touch' && !threadsPanelState.TL.pin)) { if (tlShowing() && !threadsPanelState.TL.pin) tlHide(); return; }
    const over = document.elementFromPoint(e.clientX, e.clientY);
    if (tlOwn(over) || typingIn(over)) { tlHide(); return; }
    tlShow(e.clientX, e.clientY);
  }, true);
  // A click while the pin shows starts a thread and is the layer's alone: neither the browser's own
  // Shift+click (a new window, a longer selection) nor the page's handlers (the press that holds a
  // redraw among them) see it. A mouse starts on its click; a finger or a pen on lifting, and the
  // click the browser makes of that lift is swallowed.
  // queued, as the Escape above is: its click must come after attachments' image close (index.html registers it
  // later in the page), so a Shift+click on the image's close closes the image (kit-1004 ask 2, m-20261129-032942738);
  // its pointerdown and pointerup come after thread's and before data's press listeners, which bootData queues after
  // this (index.html:10274 before :12463), so a press it swallows never sets PRESSED
  queueMicrotask(() => {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu']) window.addEventListener(type, (e: Loose) => {
      if (tlOwn(e.target) || e.target?.closest?.('#av-over')) return;
      if (type === 'pointerdown') { threadsPanelState.TL.via = e.pointerType; if (threadsPanelState.TL.pin && e.pointerType !== 'mouse') tlShow(e.clientX, e.clientY); }
      const swallow = Date.now() < threadsPanelState.TL.swallowUntil && type !== 'pointerdown' && type !== 'pointerup';
      if (!tlShowing() && !swallow) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!tlShowing()) return;
      const lift = type === 'pointerup' && e.pointerType !== 'mouse';
      if (!lift && !(type === 'click' && threadsPanelState.TL.via === 'mouse')) return;
      const at = tlHitAt(e.clientX, e.clientY);
      const hit = threadsPanelState.TL.hit ?? (at && { ...at, x: e.clientX, y: e.clientY });
      if (lift) threadsPanelState.TL.swallowUntil = Date.now() + 700;
      tlHide();
      if (hit) tlStart(hit);
    }, true);
  });
  // A peek's Start a thread (and a lesson's Retire it): a thread pinned to the record, as a Shift+click on
  // its card starts, placed at the button; it posts nothing (kit-88 spec §2.2, §2.3).
  document.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('[data-thread-on]');
    if (!b) return;
    const ref = b.dataset.threadOn;
    const r = b.getBoundingClientRect();
    const title = tLine(b.dataset.title || $('drawer-bar-title')?.querySelector('.dtitle')?.textContent, threadsCoreState.T_TITLE_MAX) || (threadsCoreState.T_KIND as Loose)[ref.split(':')[0]];
    // fix 16: the planner's question the card it was pressed on shows, picked for the thread's chip; none clears it
    threadsPanelState.TL.chipFor = b.dataset.answering ? { ref, id: b.dataset.answering } : null;
    for (const k of [...threadsPanelState.TL.chipOff]) if (k.startsWith('new|')) threadsPanelState.TL.chipOff.delete(k);
    for (const k of [...threadsPanelState.TL.chipSeen.keys()]) if (k.startsWith('new|')) threadsPanelState.TL.chipSeen.delete(k);
    tlStart({ subject: { kind: 'item', ref, quote: tCut(title, 300) }, title, x: r.left + r.width / 2, y: r.top + r.height / 2 });
  });
  // A defaulted question's How it changes: the panel's Inbox tab over the page shown (a peek it is in stays open),
  // the question's answered card open, in view, with its Overrule field focused (the target rides on the
  // click: the head keeps no such key).
  document.addEventListener('click', (e: Loose) => {
    const a = e.target.closest?.('[data-answered-go]');
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const qid = a.dataset.answeredGo;
    // inboxAt opens the card (kit-713: answered cards show once opened)
    inboxGo({ scrollTo: `#a-${CSS.escape(qid)}`, then: (card: Loose) => card.querySelector('[data-overrule]')?.focus({ preventScroll: true }) });
  });
  // Any other in-page link to the Inbox (the Loop's "waiting for you in the Inbox", the lesson peek's "Keep or retire
  // it in the Inbox"): its tab over the page shown, never a #inbox hop, which would redirect to Overview (kit-100 spec
  // §2.4). The href stays #inbox for a new tab, which the redirect serves; a modified click is the browser's.
  document.addEventListener('click', (e: Loose) => {
    const a = e.target.closest?.('a[href="#inbox"]');
    if (!a || a.matches('[data-answered-go]') || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.button) return;
    e.preventDefault();
    inboxGo();
  });
  // kit-1616: through window, as index.html calls it by name, so a test that replaces it sees the tab's draw (kit-1103's rule)
  threadsTabs.register({ id: 'inbox', label: 'Inbox', render: (el: Loose) => { el.innerHTML = ((window as Loose).inboxPaneHtml ?? inboxPaneHtml)(); } });
  // Terminal (kit-614, terminal@1): Supervisor | Shell, then the shown one's box, drawn by #term-js; disabled in the /view/ tab
  threadsTabs.register({ id: 'terminal', label: 'Terminal', disabled: !!viewer(), render: (el: Loose) => { const w = isTermTab(threadState.TH.th) && (threadState.TH.th !== 'session' || (TERM as Loose).sessionT) ? threadState.TH.th : 'supervisor'; el.innerHTML = termBarHtml(w); termRender(w, $('th-term')); } });
  // Terminal's Supervisor | Shell (a sub bar in the pane): a click or an arrow key is thGo's, a new entry, or under a
  // peek the stamp's page replaced; bindTabBar focuses the tab after the draw
  bindTabBar(($('th-pane') as Loose), { onSelect: (id: Loose) => { thSync(); if (isTermTab(id) && id !== threadState.TH.th) thGo({ th: id, focus: true }); } });
  // The Inbox filter (a segmented control in the pane): a press writes its own th (threads, never open), a new entry,
  // and thFocus('thf') puts the focus back on it after the draw; the pressed one does nothing
  $('th-pane')?.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('.seg [data-thf]');
    if (!b || !($('th-pane') as Loose).contains(b)) return;
    thSync();
    if (b.dataset.thf !== panelFilter(threadState.TH.th)) thGo({ th: b.dataset.thf, focus: true });
  });
  // Choosing a tab is a Threads change (kit-100 spec §2.2): Inbox gives th=inbox, Terminal th=supervisor; the tab
  // shown does nothing; an in-panel t is dropped either way (thGo keeps a floating one).
  bindTabBar(($('th-tabs') as Loose), { onSelect: (id: Loose) => {
    thSync();
    if (id === panelTab(threadState.TH.th)) return;
    if (threadState.TH.i) { const p: Loose = parseHead(thHead(), SHELL_ROUTES); thReplace(headFor({ page: p.page, state: { ...p.state, i: undefined } })); }
    thGo({ th: id === 'terminal' ? 'supervisor' : 'inbox', focus: 'tab' });
  } });
  // the page's slide beside the panel has ended: what sits on it (pins, a floating card) placed where it now is
  document.querySelector('.main')?.addEventListener('transitionend', (e: Loose) => { if (e.target === e.currentTarget && e.propertyName === 'margin-right') tlDraw(); });
  $('th-body')?.addEventListener('scroll', tlReplaceSoon, { passive: true });
  addEventListener('scroll', () => { if (threadState.TH.th === 'inbox') tlReplaceSoon(); }, { passive: true });
  $('threads')?.addEventListener('transitionend', (e: Loose) => { if (e.target === e.currentTarget) tlReplace(); });
  // the pins on the Inbox's cards placed again with the page's scroll under Questions too (as under th=inbox), TH synced first (thSync, as every handler that compares with TH.th)
  addEventListener('scroll', () => { thSync(); if (threadState.TH.th === 'questions') tlReplaceSoon(); }, { passive: true });
  // the Inbox feed's listeners (kit-713's qt-feed region, after qt-tabs in index.html)
  bootFeed();
  // kit-1128: a question's view's listeners (kit-715's qt-question region, after qt-feed and qt-bar in index.html)
  bootQuestion();
}
