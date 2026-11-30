// kit-1004: bootThreadsPanel(), the statements index.html's threads-panel lines run at load, in its order, which
// ThreadsPanelClient's effect runs once (APPS.md, apps-src@2: a view's module starts no work at its top level).
import { inboxTyping, tlEl, tlOwn, tlShowing } from '../../lib/threads-panel-rules';
import { threadsTabs } from '../../shared/shell/shell';
import { inboxCount, typingIn } from '../data';
import { bindTabBar } from '../shell';
import { $ } from '../shell/page';
import { viewer } from '../shell/state';
import { isTermTab, termRender } from '../terminal';
import { tlDraw, tlReplace, tsOn, tsRaise } from '../thread';
import { threadState } from '../thread/state';
import { tCut, tLine } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { viewerState } from '../viewer/state';
import { inboxGo, tCounts, thBack, thCurrent, thGo, thListHtml, thSync, tlClose, tlHide, tlHitAt, tlPinMode, tlReplaceSoon, tlShow, tlStart } from './panel';
import { threadsPanelState } from './state';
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
    const title = tLine($('drawer-bar-title')?.querySelector('.dtitle')?.textContent, threadsCoreState.T_TITLE_MAX) || (threadsCoreState.T_KIND as Loose)[ref.split(':')[0]];
    tlStart({ subject: { kind: 'item', ref, quote: tCut(title, 300) }, title, x: r.left + r.width / 2, y: r.top + r.height / 2 });
  });
  // A defaulted question's How it changes: the panel's Inbox tab over the page shown (a peek it is in stays open),
  // its Answered list open, the question's card in view with its Overrule field focused (the target rides on the
  // click: the head keeps no such key).
  document.addEventListener('click', (e: Loose) => {
    const a = e.target.closest?.('[data-answered-go]');
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const qid = a.dataset.answeredGo;
    // the list opened first, so the card has a box to scroll to (a render keeps it open)
    ($('answered-wrap') as Loose)!.open = true;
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
  // The Inbox tab (kit-100 spec §2.2), first: its count is the Inbox's (red, by a page rule: not `waiting`); its pane
  // is empty, since #th-inbox, which render() fills, is shown by thDraw, so a throw here can't hide the Inbox. In the
  // /view/ tab (no Inbox data, no render()) the pane is one line to the dashboard's Inbox; the count is hello's (kit-100 spec §2.8).
  threadsTabs.register({ id: 'inbox', label: 'Inbox', count: () => inboxCount() || null, render: (el: Loose) => { el.innerHTML = viewer() ? '<p><a class="linkish" href="/#overview?th=inbox">Answer questions on the dashboard.</a></p>' : ''; } });
  threadsTabs.register({ id: 'threads', label: 'Threads', count: () => tCounts(threadsPanelState.TL.threads).you || null, render: (el: Loose) => { el.innerHTML = thListHtml(); } });
  // The terminal tabs (kit-614, terminal@1): each pane is its tab's box, drawn by #term-js; disabled in the /view/ tab
  threadsTabs.register({ id: 'supervisor', label: 'Supervisor', disabled: !!viewer(), render: (el: Loose) => termRender('supervisor', el) });
  threadsTabs.register({ id: 'shell', label: 'Shell', disabled: !!viewer(), render: (el: Loose) => termRender('shell', el) });
  // Choosing a tab is a Threads change (kit-100 spec §2.2): Inbox gives th=inbox, Threads th=open; an in-panel t is
  // dropped either way (thGo keeps a floating one).
  // the list's Open and Resolved, a sub tab bar (index.html at 0c02144e, kit-615): a choice is a Threads change
  bindTabBar(($('th-pane') as Loose), { onSelect: (id: Loose) => { thSync(); if ((id === 'open' || id === 'resolved') && id !== (threadState.TH.th === 'resolved' ? 'resolved' : 'open')) thGo({ th: id, focus: true }); } });
  bindTabBar(($('th-tabs') as Loose), { onSelect: (id: Loose) => { thSync(); const at = threadState.TH.th === 'inbox' || isTermTab(threadState.TH.th) ? threadState.TH.th : 'threads'; if (id !== at) thGo({ th: id === 'threads' ? 'open' : id, focus: 'tab' }); } });
  // the page's slide beside the panel has ended: what sits on it (pins, a floating card) placed where it now is
  document.querySelector('.main')?.addEventListener('transitionend', (e: Loose) => { if (e.target === e.currentTarget && e.propertyName === 'margin-right') tlDraw(); });
  $('th-body')?.addEventListener('scroll', tlReplaceSoon, { passive: true });
  addEventListener('scroll', () => { if (threadState.TH.th === 'inbox') tlReplaceSoon(); }, { passive: true });
  $('threads')?.addEventListener('transitionend', (e: Loose) => { if (e.target === e.currentTarget) tlReplace(); });
}
