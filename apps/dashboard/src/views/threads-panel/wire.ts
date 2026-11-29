// kit-1004: wires threads-panel's two lib modules once, at load (kit-1003's and kit-997's pattern): the state objects
// and the values they read, as the same objects, and each function wrapped in an arrow, so an import cycle can't hand
// a lib an unset binding (cast: their parameters are fixed, and a spread into them is TS2556, ruling
// m-20261128-054038815). data's live `loading` is read through its module's namespace. index.tsx and client.tsx
// import this file.
import { sha256Js } from '../../lib/review-bridge';
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { wireThreadsPanelPresence } from '../../lib/threads-panel-presence';
import { wireThreadsPanelRules } from '../../lib/threads-panel-rules';
import { load } from '../data';
import * as dataBoot from '../data/boot';
import { parseHead } from '../shell';
import { viewer } from '../shell/state';
import { TERM } from '../terminal/term';
import { threadsCoreState } from '../threads-core/state';
import { tlRefresh } from './panel';
import { threadsPanelState } from './state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

wireThreadsPanelRules({
  threadsCoreState,
});
wireThreadsPanelPresence({
  dataBoot,
  load: (...a: Loose[]) => (load as Loose)(...a),
  parseHead: (...a: Loose[]) => (parseHead as Loose)(...a),
  sha256Js: (...a: Loose[]) => (sha256Js as Loose)(...a),
  SHELL_ROUTES,
  TERM,
  threadsPanelState,
  tlRefresh: (...a: Loose[]) => (tlRefresh as Loose)(...a),
  viewer: (...a: Loose[]) => (viewer as Loose)(...a),
});
