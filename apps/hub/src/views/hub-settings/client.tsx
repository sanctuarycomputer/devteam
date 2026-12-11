'use client';
// kit-1010: hub-settings' client code. Its top level runs once when its chunk loads in the browser and registers
// the view's 3 COMPAT globals (oaDrawPeople, oaLoad, paintSettings): each the binding the view's own modules use.
// expose() registers nothing on the server. HubSettingsClient renders nothing; its one effect runs bootSettings()
// once (hub.html's three load-time listeners: Settings' scroll, Escape, and the click outside the ⋯ menu), behind
// this module's flag, so a remount (development's double effect) adds nothing twice.
import { useEffect } from 'react';
import { expose } from '@shared/compat';
import { bootSettings, oaDrawPeople, oaLoad } from './access';
import { paintSettings } from './settings';
import { hubSettingsState } from './state';

expose('oaDrawPeople', oaDrawPeople);
expose('oaLoad', oaLoad);
expose('paintSettings', paintSettings);
// kit-1450: hub.html's top-level let pushSub, a carry-over outside COMPAT that test/flash-hub.test.mjs:256 assigns in
// the page (Send a test posts its endpoint), a getter and setter over hubSettingsState
if (typeof window !== 'undefined') Object.defineProperty(window, 'pushSub', { get: () => hubSettingsState.pushSub, set: (v) => { hubSettingsState.pushSub = v; }, configurable: false });

let booted = false; // bootSettings() has run

export default function HubSettingsClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootSettings();
  }, []);
  return null;
}
