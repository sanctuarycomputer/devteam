// kit-1004: the dashboard's /presence socket (index.html's threads-panel lines, #827; ruling
// m-20261129-024905059-supervisor: its own lib module). It imports nothing: each name it reads from another view or
// module is a binding views/threads-panel/wire.ts sets once (wireThreadsPanelPresence), and VIEWER is viewer().
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// the bindings wireThreadsPanelPresence sets: each starts as nothing, so a call before the wiring fails as a stub's does
let SHELL_ROUTES: Loose = undefined, TERM: Loose = undefined, dataBoot: Loose = {}, load: Loose = undefined, parseHead: Loose = undefined, sha256Js: Loose = undefined, threadsPanelState: Loose = {}, tlRefresh: Loose = undefined, viewer: Loose = undefined;
const WIRED = new Set(['SHELL_ROUTES', 'TERM', 'dataBoot', 'load', 'parseHead', 'sha256Js', 'threadsPanelState', 'tlRefresh', 'viewer']);
// each own key of w that names a binding sets it (even to undefined); any other key throws
export function wireThreadsPanelPresence(w: { [k: string]: Loose }) {
  for (const k of Object.keys(w)) if (!WIRED.has(k)) throw new Error(`threads-panel: ${k} is not a wire key`);
  if (Object.hasOwn(w, 'SHELL_ROUTES')) SHELL_ROUTES = w.SHELL_ROUTES;
  if (Object.hasOwn(w, 'TERM')) TERM = w.TERM;
  if (Object.hasOwn(w, 'dataBoot')) dataBoot = w.dataBoot;
  if (Object.hasOwn(w, 'load')) load = w.load;
  if (Object.hasOwn(w, 'parseHead')) parseHead = w.parseHead;
  if (Object.hasOwn(w, 'sha256Js')) sha256Js = w.sha256Js;
  if (Object.hasOwn(w, 'threadsPanelState')) threadsPanelState = w.threadsPanelState;
  if (Object.hasOwn(w, 'tlRefresh')) tlRefresh = w.tlRefresh;
  if (Object.hasOwn(w, 'viewer')) viewer = w.viewer;
}

// ---- live: the dashboard's /presence socket (presence@1 §8, §9) ----
// The page says here, and on the server's changed (the log grew, or a session's thread-working mark
// moved) reads /api/threads at once and /api/data at most once every 3 s, so a reply shows when it is
// written, not at the next poll. The polls stay as they are: they are the fallback while the socket
// is down or refused, and they bring what no changed covers (the supervisor's terminal, a prompt).
// Reconnects after 1, 2, 4 … 30 s; closed once hidden 60 s, opened again when shown. Who the page
// is comes only from the server (the gateway's headers on a box): it sends no name.
export const PRES = { ws: null, live: false, welcomed: 0, tries: 0, retry: null, parked: false, hiddenTimer: null, hereKey: null, dataAt: -Infinity, dataTimer: null };
export const PRES_DATA_MS = 3000;
export const PRES_HIDDEN_MS = 60000;
// a page's one tab key (presence@1 §5); its filters are never a tab
export const PRES_TAB = { goals: 'gt', loop: 'lt', sensors: 'st', progress: 'pt' };
// an `at` part as §5 sends it: as it is when in the set, else h: and 16 hex of its SHA-256
export const presPart = (v: Loose) => (typeof v !== 'string' || !v ? null : /^[A-Za-z0-9._:@/-]{1,120}$/.test(v) ? v : `h:${sha256Js(new TextEncoder().encode(v)).slice(0, 16)}`);
export function presAt() {
  const thread = presPart(threadsPanelState.TL.open);
  if (viewer()) return { page: 'view', tab: null, peek: null, art: viewer().kind === 'artifact' ? presPart(`${viewer().name}@${viewer().at}`) : null, thread };
  const h = parseHead(location.hash, SHELL_ROUTES);
  const page = h.page ?? h.home ?? 'overview';
  return { page: presPart(page), tab: presPart((PRES_TAB as Loose)[page] ? h.state?.[(PRES_TAB as Loose)[page]] : null), peek: presPart(h.state?.p), art: null, thread };
}
// §9: seen, and when the hub frames it, only while the hub shows its frame (unheard counts as hidden)
export const presShown = () => document.visibilityState === 'visible' && (!!viewer() || window.parent === window || (!!TERM.hubOrigin && !TERM.hubHidden));
export function presConnect() {
  if (PRES.ws || PRES.parked || PRES.retry !== null) return;
  let ws: Loose;
  try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/presence`); } catch { return void presRetry(); }
  PRES.ws = ws;
  ws.addEventListener('message', (e: Loose) => { if (PRES.ws === ws) presMessage(e.data); });
  ws.addEventListener('close', () => presClosed(ws));
}
export function presRetry() {
  const ms = Math.min(30000, 1000 * 2 ** Math.min(PRES.tries, 5));
  PRES.tries += 1;
  PRES.retry = (setTimeout(() => { PRES.retry = null; presConnect(); }, ms) as Loose);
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
  try { (PRES.ws as Loose).send(JSON.stringify(m)); return true; } catch { return false; }
}
// here, when the spot or the visibility changed (or `force`); cheap enough to call on every draw
export function presHere(force: Loose = false) {
  if (!PRES.live) return;
  const at = presAt();
  const visible = presShown();
  const key = JSON.stringify([at, visible]);
  if (!force && key === PRES.hereKey) return;
  if (presSend({ t: 'here', at, visible })) PRES.hereKey = (key as Loose);
}
export function presMessage(data: Loose) {
  let m: Loose;
  try { m = JSON.parse(data); } catch { return; }
  if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
  if (m.t === 'welcome') {
    PRES.live = true;
    PRES.tries = 0;
    presHere(true);
    // back after a drop: what changed meanwhile is read now, not at the next poll
    if (PRES.welcomed++) presChanged();
  } else if (m.t === 'ping') presSend({ t: 'pong' });
  else if (m.t === 'changed') presChanged();
  // people and move: this page draws no faces yet
}
// the threads at once; /api/data at most once every 3 s, a change inside the window read at its end,
// after any read in flight (load() takes one at a time)
export function presChanged() {
  tlRefresh();
  if (viewer() || PRES.dataTimer) return;
  const data = () => { PRES.dataTimer = null; PRES.dataAt = Date.now(); Promise.resolve(dataBoot.loading).catch(() => {}).then(() => load()); };
  const wait = PRES.dataAt + PRES_DATA_MS - Date.now();
  if (wait <= 0) data();
  else PRES.dataTimer = (setTimeout(data, wait) as Loose);
}
// on every change of the tab's or the hub frame's visibility, and once at start
export function presVisibility() {
  clearTimeout((PRES.hiddenTimer as Loose));
  PRES.hiddenTimer = null;
  if (presShown()) {
    if (PRES.parked) { PRES.parked = false; presConnect(); }
    return void presHere();
  }
  presHere();
  PRES.hiddenTimer = (setTimeout(() => {
    PRES.hiddenTimer = null;
    if (presShown()) return;
    PRES.parked = true;
    clearTimeout((PRES.retry as Loose));
    PRES.retry = null;
    if (PRES.ws) (PRES.ws as Loose).close(); else presClosed(null);
  }, PRES_HIDDEN_MS) as Loose);
}
export function presStart() {
  document.addEventListener('visibilitychange', presVisibility);
  addEventListener('hashchange', () => presHere());
  presConnect();
  presVisibility();
}
