// kit-1010: the hub-settings view of the hub's / route, ported from hub.html 1977-2566 (the hub's Settings, Your
// sign-in and People). The hub shell renders its markup (#settings-view > #hub-settings, kit-1008), which
// paintSettings fills; HubSettingsClient boots the view once. Below, every function another view calls from it
// (APPS.md, The view stubs' exports), and COMPAT's two other functions, each a hoisted function that calls the
// view's module at call time. Its modules import other views, so call these from a function another view runs
// later, never at its top level.
import * as Access from './access';
import HubSettingsClient from './client';
import * as Settings from './settings';

export default function View() {
  return <HubSettingsClient />;
}

export function paintSettings(...a: Parameters<typeof Settings.paintSettings>): ReturnType<typeof Settings.paintSettings> {
  return Settings.paintSettings(...a);
}

export function oaToast(...a: Parameters<typeof Access.oaToast>): ReturnType<typeof Access.oaToast> {
  return Access.oaToast(...a);
}

export function oaLoad(...a: Parameters<typeof Access.oaLoad>): ReturnType<typeof Access.oaLoad> {
  return Access.oaLoad(...a);
}

export function oaDrawPeople(...a: Parameters<typeof Access.oaDrawPeople>): ReturnType<typeof Access.oaDrawPeople> {
  return Access.oaDrawPeople(...a);
}
