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

expose('oaDrawPeople', oaDrawPeople);
expose('oaLoad', oaLoad);
expose('paintSettings', paintSettings);

let booted = false; // bootSettings() has run

export default function HubSettingsClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootSettings();
  }, []);
  return null;
}
