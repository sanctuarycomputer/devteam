// kit-1005: one thread of the dashboard's / route, ported from index.html (thread's lines: the script's thread code;
// spec, Where each part goes). thread has no markup or CSS of its own there: its card, pins and pane question write
// into threads-panel's markup (#tl), the viewer's and the Inbox's. A server module. Below, every function another view
// calls from it (APPS.md, The view stubs' exports): each a hoisted function that calls thread's module at call time.
import './wire';
import * as Thread from './thread';
import * as Rules from '../../lib/thread-rules';
import * as Send from '../../lib/thread-send';
import ThreadClient from './client';

export default function View() {
  return <ThreadClient />;
}

export function askDraw(...a: Parameters<typeof Thread.askDraw>): ReturnType<typeof Thread.askDraw> {
  return Thread.askDraw(...a);
}

export function askSet(...a: Parameters<typeof Thread.askSet>): ReturnType<typeof Thread.askSet> {
  return Thread.askSet(...a);
}

export function askShown(...a: Parameters<typeof Rules.askShown>): ReturnType<typeof Rules.askShown> {
  return Rules.askShown(...a);
}

export function avFrameLoad(...a: Parameters<typeof Thread.avFrameLoad>): ReturnType<typeof Thread.avFrameLoad> {
  return Thread.avFrameLoad(...a);
}

export function sendKey(...a: Parameters<typeof Thread.sendKey>): ReturnType<typeof Thread.sendKey> {
  return Thread.sendKey(...a);
}

export function thAdopt(...a: Parameters<typeof Thread.thAdopt>): ReturnType<typeof Thread.thAdopt> {
  return Thread.thAdopt(...a);
}

export function tlCard(...a: Parameters<typeof Thread.tlCard>): ReturnType<typeof Thread.tlCard> {
  return Thread.tlCard(...a);
}

export function tlDraftPrune(...a: Parameters<typeof Thread.tlDraftPrune>): ReturnType<typeof Thread.tlDraftPrune> {
  return Thread.tlDraftPrune(...a);
}

export function tlDraw(...a: Parameters<typeof Thread.tlDraw>): ReturnType<typeof Thread.tlDraw> {
  return Thread.tlDraw(...a);
}

export function tlHeld(...a: Parameters<typeof Rules.tlHeld>): ReturnType<typeof Rules.tlHeld> {
  return Rules.tlHeld(...a);
}

export function tlMarkRow(...a: Parameters<typeof Thread.tlMarkRow>): ReturnType<typeof Thread.tlMarkRow> {
  return Thread.tlMarkRow(...a);
}

export function tlPins(...a: Parameters<typeof Thread.tlPins>): ReturnType<typeof Thread.tlPins> {
  return Thread.tlPins(...a);
}

export function tlPinsInto(...a: Parameters<typeof Rules.tlPinsInto>): ReturnType<typeof Rules.tlPinsInto> {
  return Rules.tlPinsInto(...a);
}

export function tlReplace(...a: Parameters<typeof Thread.tlReplace>): ReturnType<typeof Thread.tlReplace> {
  return Thread.tlReplace(...a);
}

export function tsFrame(...a: Parameters<typeof Thread.tsFrame>): ReturnType<typeof Thread.tsFrame> {
  return Thread.tsFrame(...a);
}

export function tsOn(...a: Parameters<typeof Thread.tsOn>): ReturnType<typeof Thread.tsOn> {
  return Thread.tsOn(...a);
}

export function tsPost(...a: Parameters<typeof Thread.tsPost>): ReturnType<typeof Thread.tsPost> {
  return Thread.tsPost(...a);
}

export function tsRaise(...a: Parameters<typeof Thread.tsRaise>): ReturnType<typeof Thread.tsRaise> {
  return Thread.tsRaise(...a);
}

export function tState(...a: Parameters<typeof Thread.tState>): ReturnType<typeof Thread.tState> {
  return Thread.tState(...a);
}
