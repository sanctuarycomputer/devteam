// kit-1011 (ruling m-20261129-230908207): hub-threads' presence (5c741466): the socket that tells the hub's server the Overview is looked at (H 2938-3009), ported
// statement for statement from hub.html at 91c788ae by checks/gen.mjs (the ticket's records), in H's order and words.
// Nothing runs at the module's top level but its declarations.
import { tlActive } from './layer';
import { tlRefresh } from './send';
import { hubThreadsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;
// hub.html's TL: the view's state object (state.ts), which nothing reassigns
const TL = hubThreadsState.TL;

// ---- live: the hub's /presence socket (presence@1 §8) ----
// The page says here, and on the hub's changed (its threads with the operator changed) reads them at
// once while the Overview shows, so the operator's reply appears when it is written. The polls stay as
// they are, the fallback while the socket is down or refused, and what brings the operator's state.
// Reconnects after 1, 2, 4 … 30 s; closed once hidden 60 s, opened again when shown.
export const PRES: Loose = { ws: null, live: false, welcomed: 0, tries: 0, retry: null, parked: false, hiddenTimer: null, hereKey: null };
export const PRES_HIDDEN_MS = 60000;
export const presShown = () => document.visibilityState === 'visible';
export function presConnect() {
  if (PRES.ws || PRES.parked || PRES.retry !== null) return;
  let ws;
  try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/presence`); } catch { return void presRetry(); }
  PRES.ws = ws;
  ws.addEventListener('message', (e: Loose) => { if (PRES.ws === ws) presMessage(e.data); });
  ws.addEventListener('close', () => presClosed(ws));
}
export function presRetry() {
  const ms = Math.min(30000, 1000 * 2 ** Math.min(PRES.tries, 5));
  PRES.tries += 1;
  PRES.retry = setTimeout(() => { PRES.retry = null; presConnect(); }, ms);
}
export function presClosed(ws: Loose) {
  if (PRES.ws !== ws) return;
  PRES.ws = null;
  PRES.live = false;
  PRES.hereKey = null;
  if (!PRES.parked) presRetry();
}
export function presSend(m: Loose) {
  if (!PRES.ws || !PRES.live) return false;
  try { PRES.ws.send(JSON.stringify(m)); return true; } catch { return false; }
}
// here, when the thread open or the visibility changed (or `force`); an operator thread's id is in
// §5's set, anything else is sent as nothing
export function presHere(force = false) {
  if (!PRES.live) return;
  const thread = typeof TL.open === 'string' && /^[A-Za-z0-9._:@/-]{1,120}$/.test(TL.open) ? TL.open : null;
  const at = { page: 'hub', tab: null, peek: null, art: null, thread };
  const visible = presShown();
  const key = JSON.stringify([at, visible]);
  if (!force && key === PRES.hereKey) return;
  if (presSend({ t: 'here', at, visible })) PRES.hereKey = key;
}
export function presMessage(data: Loose) {
  let m;
  try { m = JSON.parse(data); } catch { return; }
  if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
  if (m.t === 'welcome') {
    PRES.live = true;
    PRES.tries = 0;
    presHere(true);
    if (PRES.welcomed++ && tlActive()) tlRefresh(); // back after a drop: what changed meanwhile, now
  } else if (m.t === 'ping') presSend({ t: 'pong' });
  else if (m.t === 'changed' && tlActive()) tlRefresh();
}
export function presVisibility() {
  clearTimeout(PRES.hiddenTimer);
  PRES.hiddenTimer = null;
  if (presShown()) {
    if (PRES.parked) { PRES.parked = false; presConnect(); }
    return void presHere();
  }
  presHere();
  PRES.hiddenTimer = setTimeout(() => {
    PRES.hiddenTimer = null;
    if (presShown()) return;
    PRES.parked = true;
    clearTimeout(PRES.retry);
    PRES.retry = null;
    if (PRES.ws) PRES.ws.close(); else presClosed(null);
  }, PRES_HIDDEN_MS);
}
