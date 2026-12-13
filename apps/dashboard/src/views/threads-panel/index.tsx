// kit-1004: the threads panel of the dashboard's / route, ported from index.html (threads-panel's lines: the
// css-threads region, the html-tl and html-threads markup, and the script's threads-panel code; spec, Where each part
// goes). A server module: its markup is exported once into the page, outside .app as index.html has it, and the script
// writes into it. Below, every function another view calls from it (APPS.md, The view stubs' exports, and #827's three
// presence functions): each a hoisted function that calls threads-panel's module at call time; and FEED (kit-1116),
// the one value, read from feed.ts when this module loads.
import './threads-panel.css';
import './wire';
import * as Panel from './panel';
import * as Feed from './feed';
import * as Question from './question';
import * as Rules from '../../lib/threads-panel-rules';
import * as Presence from '../../lib/threads-panel-presence';
import ThreadsPanelClient from './client';
import Button from '../../shared/ui/button';
import NoShell from '../../shared/ui/no-shell';

export default function View() {
  return (
    <>
      {/* html-tl start */}
      {/* the thread layer: outside <main>, which the 10 s refresh rebuilds */}
      <NoShell id="tl">
        <div id="tl-pins" className="tl-pins"></div>
        <div id="tl-hl" className="tl-hl" hidden></div>
        <div id="tl-chip" className="tl-chip" hidden></div>
        <div id="tl-cursor" className="tl-cursor" hidden aria-hidden="true"><svg viewBox="0 0 28 36" width="28" height="36"><path d="M14 35C14 35 2 21 2 13a12 12 0 0 1 24 0c0 8-12 22-12 22z"/><circle cx="14" cy="13" r="4.5"/></svg></div>
        <div id="tl-card" className="tl-card" role="dialog" aria-label="A thread with the supervisor" hidden></div>
      </NoShell>
      {/* html-tl end */}
      {/* html-threads start */}
      {/* the Threads panel (kit-89 spec §2.1): on <body>, outside .app, so the /view/ tab has it too. Its head: the
           tabs, then Pin, New thread and ×; its body: the selected tab's pane, the slot the in-panel card lives in, and
           the Inbox (kit-100 spec §2.1: the one element, shown on the Inbox tab): the terminal's ask card, the feed
           (kit-713), and the question, lesson and answered cards, each shown only once opened from its row */}
      <aside className="threads" id="threads" aria-label="Threads">
        <div className="threads-head"><div id="th-tabs"></div><span className="end"><Button type="button" kind="ghost" icon id="tl-pinbtn" pressed={false} label="Pin" title="Point at something to start a thread: for a phone, or for a long look around"><i className="icon-map-pin" aria-hidden="true"></i></Button><Button type="button" kind="ghost" icon data={{ 'tl-new': '' }} label="New thread" title="New thread"><i className="icon-plus" aria-hidden="true"></i></Button><Button type="button" kind="ghost" icon id="th-close" label="Close Threads"><i className="icon-x" aria-hidden="true"></i></Button></span></div>
        {/* the panel's flash zone (flash@1, kit-738): live while the panel is the whole window (900px and below) */}
        <div id="th-flashes" className="flashes"></div>
        <div className="threads-body" id="th-body" role="tabpanel"><div id="th-pane"></div><NoShell id="th-card-slot"></NoShell><div id="th-inbox" className="th-inbox" hidden>
          <div id="ask-inbox"></div>
          <ul id="tl-list" className="thread-list qt-feed" aria-label="The Inbox"></ul><p className="empty" id="qt-none" hidden>None</p>
          <div id="questions"></div>
          <div id="answered"></div>
        </div></div>
      </aside>
      {/* html-threads end */}
      <ThreadsPanelClient />
    </>
  );
}

export function dataAnswered(...a: Parameters<typeof Panel.dataAnswered>): ReturnType<typeof Panel.dataAnswered> {
  return Panel.dataAnswered(...a);
}

// kit-1116: the Inbox feed's object (the same one feed.ts draws from) and its draw, which data's inboxFill runs (kit-713)
export const FEED = Feed.FEED;
export function feedDraw(...a: Parameters<typeof Feed.feedDraw>): ReturnType<typeof Feed.feedDraw> {
  return Feed.feedDraw(...a);
}
// kit-1128: the card open as the route's i has it, and the Inbox's card for an i (kit-715)
export function feedSync(...a: Parameters<typeof Feed.feedSync>): ReturnType<typeof Feed.feedSync> {
  return Feed.feedSync(...a);
}
export function inboxCardOf(...a: Parameters<typeof Feed.inboxCardOf>): ReturnType<typeof Feed.inboxCardOf> {
  return Feed.inboxCardOf(...a);
}
export function inboxAt(...a: Parameters<typeof Panel.inboxAt>): ReturnType<typeof Panel.inboxAt> {
  return Panel.inboxAt(...a);
}

export function inboxGo(...a: Parameters<typeof Panel.inboxGo>): ReturnType<typeof Panel.inboxGo> {
  return Panel.inboxGo(...a);
}

export function inboxTyping(...a: Parameters<typeof Rules.inboxTyping>): ReturnType<typeof Rules.inboxTyping> {
  return Rules.inboxTyping(...a);
}

export function inInbox(...a: Parameters<typeof Rules.inInbox>): ReturnType<typeof Rules.inInbox> {
  return Rules.inInbox(...a);
}

export function presHere(...a: Parameters<typeof Presence.presHere>): ReturnType<typeof Presence.presHere> {
  return Presence.presHere(...a);
}

export function presStart(...a: Parameters<typeof Presence.presStart>): ReturnType<typeof Presence.presStart> {
  return Presence.presStart(...a);
}

export function presVisibility(...a: Parameters<typeof Presence.presVisibility>): ReturnType<typeof Presence.presVisibility> {
  return Presence.presVisibility(...a);
}

// kit-1128: a question's view (kit-715): Ask about this's words and a question's own thread, which words reaches; the
// open question a subject is about (thread's tlCard, tlSend's wire), the view's slot, its chat side and Back
export function qvAskWords(...a: Parameters<typeof Question.qvAskWords>): ReturnType<typeof Question.qvAskWords> {
  return Question.qvAskWords(...a);
}
export function qvThread(...a: Parameters<typeof Question.qvThread>): ReturnType<typeof Question.qvThread> {
  return Question.qvThread(...a);
}
export function qvRef(...a: Parameters<typeof Question.qvRef>): ReturnType<typeof Question.qvRef> {
  return Question.qvRef(...a);
}
export function qvOf(...a: Parameters<typeof Question.qvOf>): ReturnType<typeof Question.qvOf> {
  return Question.qvOf(...a);
}
export function qvSlot(...a: Parameters<typeof Question.qvSlot>): ReturnType<typeof Question.qvSlot> {
  return Question.qvSlot(...a);
}
export function qvChatting(...a: Parameters<typeof Question.qvChatting>): ReturnType<typeof Question.qvChatting> {
  return Question.qvChatting(...a);
}
export function qvBack(...a: Parameters<typeof Question.qvBack>): ReturnType<typeof Question.qvBack> {
  return Question.qvBack(...a);
}
export function tArtFpNow(...a: Parameters<typeof Panel.tArtFpNow>): ReturnType<typeof Panel.tArtFpNow> {
  return Panel.tArtFpNow(...a);
}

export function tHad(...a: Parameters<typeof Panel.tHad>): ReturnType<typeof Panel.tHad> {
  return Panel.tHad(...a);
}

export function thBack(...a: Parameters<typeof Panel.thBack>): ReturnType<typeof Panel.thBack> {
  return Panel.thBack(...a);
}

export function thButton(...a: Parameters<typeof Panel.thButton>): ReturnType<typeof Panel.thButton> {
  return Panel.thButton(...a);
}

export function thCarry(...a: Parameters<typeof Panel.thCarry>): ReturnType<typeof Panel.thCarry> {
  return Panel.thCarry(...a);
}

export function thDraw(...a: Parameters<typeof Panel.thDraw>): ReturnType<typeof Panel.thDraw> {
  return Panel.thDraw(...a);
}

export function thEscapePage(...a: Parameters<typeof Panel.thEscapePage>): ReturnType<typeof Panel.thEscapePage> {
  return Panel.thEscapePage(...a);
}

export function thFreshness(...a: Parameters<typeof Panel.thFreshness>): ReturnType<typeof Panel.thFreshness> {
  return Panel.thFreshness(...a);
}

export function thGo(...a: Parameters<typeof Panel.thGo>): ReturnType<typeof Panel.thGo> {
  return Panel.thGo(...a);
}

export function thOpenRow(...a: Parameters<typeof Panel.thOpenRow>): ReturnType<typeof Panel.thOpenRow> {
  return Panel.thOpenRow(...a);
}

export function thRemember(...a: Parameters<typeof Panel.thRemember>): ReturnType<typeof Panel.thRemember> {
  return Panel.thRemember(...a);
}

export function thRoute(...a: Parameters<typeof Panel.thRoute>): ReturnType<typeof Panel.thRoute> {
  return Panel.thRoute(...a);
}

export function thWidth(...a: Parameters<typeof Rules.thWidth>): ReturnType<typeof Rules.thWidth> {
  return Rules.thWidth(...a);
}

export function tlCardFrame(...a: Parameters<typeof Panel.tlCardFrame>): ReturnType<typeof Panel.tlCardFrame> {
  return Panel.tlCardFrame(...a);
}

// kit-1469: the round card opens a round's page through it (index.html's tlGoTo)
export function tlGoTo(...a: Parameters<typeof Panel.tlGoTo>): ReturnType<typeof Panel.tlGoTo> { return Panel.tlGoTo(...a); }
export function tlClose(...a: Parameters<typeof Panel.tlClose>): ReturnType<typeof Panel.tlClose> {
  return Panel.tlClose(...a);
}

export function tlCtx(...a: Parameters<typeof Panel.tlCtx>): ReturnType<typeof Panel.tlCtx> {
  return Panel.tlCtx(...a);
}

export function tlCursor(...a: Parameters<typeof Rules.tlCursor>): ReturnType<typeof Rules.tlCursor> {
  return Rules.tlCursor(...a);
}

export function tlEl(...a: Parameters<typeof Rules.tlEl>): ReturnType<typeof Rules.tlEl> {
  return Rules.tlEl(...a);
}

export function tlFloating(...a: Parameters<typeof Rules.tlFloating>): ReturnType<typeof Rules.tlFloating> {
  return Rules.tlFloating(...a);
}

export function tlHide(...a: Parameters<typeof Panel.tlHide>): ReturnType<typeof Panel.tlHide> {
  return Panel.tlHide(...a);
}

export function tlHome(...a: Parameters<typeof Rules.tlHome>): ReturnType<typeof Rules.tlHome> {
  return Rules.tlHome(...a);
}

export function tlInboxHome(...a: Parameters<typeof Panel.tlInboxHome>): ReturnType<typeof Panel.tlInboxHome> {
  return Panel.tlInboxHome(...a);
}

export function tlInPanel(...a: Parameters<typeof Panel.tlInPanel>): ReturnType<typeof Panel.tlInPanel> {
  return Panel.tlInPanel(...a);
}

export function tlLeave(...a: Parameters<typeof Panel.tlLeave>): ReturnType<typeof Panel.tlLeave> {
  return Panel.tlLeave(...a);
}

export function tlMark(...a: Parameters<typeof Rules.tlMark>): ReturnType<typeof Rules.tlMark> {
  return Rules.tlMark(...a);
}

export function tlOpen(...a: Parameters<typeof Panel.tlOpen>): ReturnType<typeof Panel.tlOpen> {
  return Panel.tlOpen(...a);
}

export function tlOwn(...a: Parameters<typeof Rules.tlOwn>): ReturnType<typeof Rules.tlOwn> {
  return Rules.tlOwn(...a);
}

export function tlPinMode(...a: Parameters<typeof Panel.tlPinMode>): ReturnType<typeof Panel.tlPinMode> {
  return Panel.tlPinMode(...a);
}

export function tlRef(...a: Parameters<typeof Panel.tlRef>): ReturnType<typeof Panel.tlRef> {
  return Panel.tlRef(...a);
}

export function tlRefresh(...a: Parameters<typeof Panel.tlRefresh>): ReturnType<typeof Panel.tlRefresh> {
  return Panel.tlRefresh(...a);
}

export function tlRelay(...a: Parameters<typeof Panel.tlRelay>): ReturnType<typeof Panel.tlRelay> {
  return Panel.tlRelay(...a);
}

export function tlRoute(...a: Parameters<typeof Panel.tlRoute>): ReturnType<typeof Panel.tlRoute> {
  return Panel.tlRoute(...a);
}

export function tlRowOf(...a: Parameters<typeof Panel.tlRowOf>): ReturnType<typeof Panel.tlRowOf> {
  return Panel.tlRowOf(...a);
}

export function tlSection(...a: Parameters<typeof Panel.tlSection>): ReturnType<typeof Panel.tlSection> {
  return Panel.tlSection(...a);
}

export function tlSettingOf(...a: Parameters<typeof Panel.tlSettingOf>): ReturnType<typeof Panel.tlSettingOf> {
  return Panel.tlSettingOf(...a);
}

export function tlShowing(...a: Parameters<typeof Rules.tlShowing>): ReturnType<typeof Rules.tlShowing> {
  return Rules.tlShowing(...a);
}

export function tlStart(...a: Parameters<typeof Panel.tlStart>): ReturnType<typeof Panel.tlStart> {
  return Panel.tlStart(...a);
}

export function tlSuggOf(...a: Parameters<typeof Panel.tlSuggOf>): ReturnType<typeof Panel.tlSuggOf> {
  return Panel.tlSuggOf(...a);
}

export function tlTargetRect(...a: Parameters<typeof Panel.tlTargetRect>): ReturnType<typeof Panel.tlTargetRect> {
  return Panel.tlTargetRect(...a);
}

export function tlVisible(...a: Parameters<typeof Rules.tlVisible>): ReturnType<typeof Rules.tlVisible> {
  return Rules.tlVisible(...a);
}

export function tsPins(...a: Parameters<typeof Panel.tsPins>): ReturnType<typeof Panel.tsPins> {
  return Panel.tsPins(...a);
}

export function tsWatch(...a: Parameters<typeof Panel.tsWatch>): ReturnType<typeof Panel.tsWatch> {
  return Panel.tsWatch(...a);
}
