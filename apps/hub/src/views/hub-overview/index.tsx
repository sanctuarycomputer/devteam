// The hub's Overview (kit-1009), ported from hub.html: its CSS (363-394), its cards and menu, its paint and the
// box's memory. A server module: it renders HubOverviewClient and no markup (the Overview's containers, #overview
// and #ov-body, are the shell's). Below it is every function another view of the page calls from it (APPS.md,
// The view stubs' exports), each delegating to the module that holds it.
import './hub-overview.css';
import HubOverviewClient from './client';
import * as Cards from './cards';
import * as Memory from './memory';
import * as Paint from './paint';
import * as Rules from '../../lib/hub-overview-rules';
import * as BoxLine from '../../lib/hub-overview-box-line';

export default function View() {
  return <HubOverviewClient />;
}

export function agoText(...a: Parameters<typeof Rules.agoText>): ReturnType<typeof Rules.agoText> {
  return Rules.agoText(...a);
}

export function boxLine(...a: Parameters<typeof BoxLine.boxLine>): ReturnType<typeof BoxLine.boxLine> {
  return BoxLine.boxLine(...a);
}

export function closeMenu(...a: Parameters<typeof Cards.closeMenu>): ReturnType<typeof Cards.closeMenu> {
  return Cards.closeMenu(...a);
}

export function countsEl(...a: Parameters<typeof Cards.countsEl>): ReturnType<typeof Cards.countsEl> {
  return Cards.countsEl(...a);
}

export function el(...a: Parameters<typeof Cards.el>): ReturnType<typeof Cards.el> {
  return Cards.el(...a);
}

export function htmlEl(...a: Parameters<typeof Cards.htmlEl>): ReturnType<typeof Cards.htmlEl> {
  return Cards.htmlEl(...a);
}

export function hubKey(...a: Parameters<typeof Rules.hubKey>): ReturnType<typeof Rules.hubKey> {
  return Rules.hubKey(...a);
}

export function memoryStart(...a: Parameters<typeof Memory.memoryStart>): ReturnType<typeof Memory.memoryStart> {
  return Memory.memoryStart(...a);
}

export function openAt(...a: Parameters<typeof Cards.openAt>): ReturnType<typeof Cards.openAt> {
  return Cards.openAt(...a);
}

export function paintOverview(...a: Parameters<typeof Paint.paintOverview>): ReturnType<typeof Paint.paintOverview> {
  return Paint.paintOverview(...a);
}

export function plural(...a: Parameters<typeof Rules.plural>): ReturnType<typeof Rules.plural> {
  return Rules.plural(...a);
}

export function stateOf(...a: Parameters<typeof Cards.stateOf>): ReturnType<typeof Cards.stateOf> {
  return Cards.stateOf(...a);
}
