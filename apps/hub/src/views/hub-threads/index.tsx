// kit-1011: the hub-threads view of the hub's / route, ported from hub.html 2567-3266 at 91c788ae (ruling
// m-20261129-230908207): the threads with the operator, over the Overview. The hub shell renders its markup (#tl,
// #tl-pins, kit-1008); HubThreadsClient registers its globals and boots it once. Below, every function another view
// calls from it (APPS.md, The view stubs' exports), each a hoisted function that calls the view's module at call
// time. Its modules import other views, so call these from a function another view runs later, never at its top
// level. boxAlertNow and ownAlert are lib/hub-overview-alerts.ts's over the shell's items and the Overview's BOXMEM,
// as kit-1009's paint and cards call them, so H 3240-3266 isn't copied a second time.
import * as A from '../../lib/hub-overview-alerts';
import * as Rules from '../../lib/hub-threads-rules';
import { hubOverviewState } from '../hub-overview/state';
import { hubShellState as hs } from '../hub-shell/state';
import * as Card from './card';
import HubThreadsClient from './client';
import * as Layer from './layer';
import * as Send from './send';

export default function View() {
  return <HubThreadsClient />;
}

export function boxAlertNow(): ReturnType<typeof A.boxAlertNow> {
  return A.boxAlertNow(hs.items, hubOverviewState.BOXMEM);
}

export function ownAlert(x: Parameters<typeof A.ownAlert>[0]): ReturnType<typeof A.ownAlert> {
  return A.ownAlert(x, hs.items, hubOverviewState.BOXMEM);
}

export function tlActive(...a: Parameters<typeof Layer.tlActive>): ReturnType<typeof Layer.tlActive> {
  return Layer.tlActive(...a);
}

export function tlDraw(...a: Parameters<typeof Card.tlDraw>): ReturnType<typeof Card.tlDraw> {
  return Card.tlDraw(...a);
}

export function tlFlushFailures(...a: Parameters<typeof Send.tlFlushFailures>): ReturnType<typeof Send.tlFlushFailures> {
  return Send.tlFlushFailures(...a);
}

export function tLine(...a: Parameters<typeof Rules.tLine>): ReturnType<typeof Rules.tLine> {
  return Rules.tLine(...a);
}

export function tlLeave(...a: Parameters<typeof Layer.tlLeave>): ReturnType<typeof Layer.tlLeave> {
  return Layer.tlLeave(...a);
}

export function tlOpen(...a: Parameters<typeof Send.tlOpen>): ReturnType<typeof Send.tlOpen> {
  return Send.tlOpen(...a);
}

export function tlRefresh(...a: Parameters<typeof Send.tlRefresh>): ReturnType<typeof Send.tlRefresh> {
  return Send.tlRefresh(...a);
}

export function when(...a: Parameters<typeof Rules.when>): ReturnType<typeof Rules.when> {
  return Rules.when(...a);
}
