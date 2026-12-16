// kit-1011 (ruling m-20261129-230908207): hub-threads, presence. kit-1764: hub.html's "live: the hub's hooks on the
// shell's presence client" (#1071), on the shared client (@shared/presence), which owns the socket, here, the backoff
// and the hidden close; the hub's own socket that stood here is gone, as it went from hub.html. The client is
// wired here, at load, with the shell's four names its block reads, and `presence` put on the page as hub.html has it.
import { presence, wirePresence } from '@shared/presence';
import { escHtml, headFor, parseHead, shellPages } from '@shared/shell/shell';
import { tlActive } from './layer';
import { tlRefresh } from './send';
import { hubThreadsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;
// hub.html's TL: the view's state object (state.ts), which nothing reassigns
const TL = hubThreadsState.TL;

wirePresence({ escHtml, headFor, parseHead, shellPages });
if (typeof window !== 'undefined') Object.defineProperty(window, 'presence', { get: () => presence, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });

/* presence-hooks start */
// ---- live: the hub's hooks on the shell's presence client (dashboard-shell@6, presence@1 §8) ----
// The shell's presence object owns the socket, here, the backoff and the hidden close. On the hub's
// changed (its threads with the operator changed), and on a welcome after a drop, the hub reads its
// threads at once while the Overview shows, so the operator's reply appears when it is written. The polls
// stay as they are, the fallback while the socket is down or refused, and what brings the operator's state.
// here, when the thread open or the visibility changed; a thread id outside §5's set goes as h: and 16 hex
export function presHere() {
  presence.setAt({ page: 'hub', tab: null, peek: null, art: null, thread: TL.open ?? null });
}
export function presConnect() {
  presence.onChanged(() => { if (tlActive()) tlRefresh(); });
  presence.onLive(({ again }: Loose) => { if (again && tlActive()) tlRefresh(); });
  presHere();
  presence.start({});
}
export function presVisibility() {
  presence.recheck();
}
/* presence-hooks end */
