// kit-1004: wires threads-panel's two lib modules once, at load (kit-1003's and kit-997's pattern): the state objects
// and the values they read, as the same objects, and each function wrapped in an arrow, so an import cycle can't hand
// a lib an unset binding (cast: their parameters are fixed, and a spread into them is TS2556, ruling
// m-20261128-054038815). data's live `loading` is read through its module's namespace. index.tsx and client.tsx
// import this file. kit-1764: the presence lines take the shared client (shared/presence) and the
// dashboard's small faces. The client is wired here with the shell's four names its block reads, and the names the
// presence tests call are put on the page: `presence`, a value nothing reassigns, and headFor, which no view exposed.
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { wireThreadsPanelPresence } from '../../lib/threads-panel-presence';
import { wireThreadsPanelRules } from '../../lib/threads-panel-rules';
import { expose } from '../../shared/compat';
import { presence, presenceFaces, wirePresence } from '../../shared/presence';
import { startPresenceSmallFaces } from '../../shared/presence/small-faces';
import { escHtml, headFor, parseHead, shellPages } from '../../shared/shell/shell';
import { load } from '../data';
import * as dataBoot from '../data/boot';
import { viewer } from '../shell/state';
import { threadsCoreState } from '../threads-core/state';
import { tlRefresh } from './panel';
import { threadsPanelState } from './state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

wirePresence({ escHtml, headFor, parseHead, shellPages });
if (typeof window !== 'undefined') Object.defineProperty(window, 'presence', { get: () => presence, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
expose('headFor', headFor);
wireThreadsPanelRules({
  threadsCoreState,
});
wireThreadsPanelPresence({
  dataBoot,
  load: (...a: Loose[]) => (load as Loose)(...a),
  presence,
  SHELL_ROUTES,
  startPresenceSmallFaces: () => startPresenceSmallFaces({ presence, presenceFaces }),
  threadsPanelState,
  tlRefresh: (...a: Loose[]) => (tlRefresh as Loose)(...a),
  viewer: (...a: Loose[]) => (viewer as Loose)(...a),
});
