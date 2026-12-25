// kit-1004: the dashboard's presence lines (index.html's threads-panel lines; ruling m-20261129-024905059-supervisor:
// its own lib module). kit-1764: they are now index.html's "live: the dashboard's hooks on the shell's presence client"
// (#1071), on the shared client (shared/presence), which owns the socket. It imports nothing: each name it reads from
// another view or module is a binding views/threads-panel/wire.ts sets once (wireThreadsPanelPresence); VIEWER is
// viewer(), TL is threadsPanelState.TL, loading is dataBoot.loading.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// the bindings wireThreadsPanelPresence sets: each starts as nothing, so a call before the wiring fails as a stub's does
let SHELL_ROUTES: Loose = undefined, dataBoot: Loose = {}, load: Loose = undefined, presence: Loose = undefined, startPresenceSmallFaces: Loose = undefined, threadsPanelState: Loose = {}, tlRefresh: Loose = undefined, viewer: Loose = undefined;
const WIRED = new Set(['SHELL_ROUTES', 'dataBoot', 'load', 'presence', 'startPresenceSmallFaces', 'threadsPanelState', 'tlRefresh', 'viewer']);
// each own key of w that names a binding sets it (even to undefined); any other key throws
export function wireThreadsPanelPresence(w: { [k: string]: Loose }) {
  for (const k of Object.keys(w)) if (!WIRED.has(k)) throw new Error(`threads-panel: ${k} is not a wire key`);
  if (Object.hasOwn(w, 'SHELL_ROUTES')) SHELL_ROUTES = w.SHELL_ROUTES;
  if (Object.hasOwn(w, 'dataBoot')) dataBoot = w.dataBoot;
  if (Object.hasOwn(w, 'load')) load = w.load;
  if (Object.hasOwn(w, 'presence')) presence = w.presence;
  if (Object.hasOwn(w, 'startPresenceSmallFaces')) startPresenceSmallFaces = w.startPresenceSmallFaces;
  if (Object.hasOwn(w, 'threadsPanelState')) threadsPanelState = w.threadsPanelState;
  if (Object.hasOwn(w, 'tlRefresh')) tlRefresh = w.tlRefresh;
  if (Object.hasOwn(w, 'viewer')) viewer = w.viewer;
}

/* presence-hooks start */
// ---- live: the dashboard's hooks on the shell's presence client (dashboard-shell@6, presence@1 §8, §9) ----
// The shell's presence object owns the socket, here, the backoff, the hidden close and the hub's visibility
// word. The page adds what only it knows: the thread open, a viewer tab's spot, and its reaction to the
// server's changed (the log grew, or a session's thread-working mark moved): /api/threads at once and
// /api/data at most once every 3 s, so a reply shows when it is written, not at the next poll. The polls
// stay as they are: the fallback while the socket is down or refused.
export const PRES = { dataAt: -Infinity, dataTimer: null as Loose };
export const PRES_DATA_MS = 3000;
// here, when the spot or the visibility changed; cheap enough to call on every draw. A viewer tab's art is
// spelled as an artifact peek's version (main, wt/<worktree>, tree/<id>), so one version is one spot; a
// version no head could carry back (origin:<branch>) is no art
export function presHere() {
  const thread = threadsPanelState.TL.open ?? null;
  if (!viewer()) return void presence.setAt({ thread });
  const at = viewer().at;
  const ver = at === 'main' ? 'main' : at.startsWith('tree:') ? `tree/${at.slice(5)}` : /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(at) ? `wt/${at}` : null;
  const art = viewer().kind === 'artifact' && ver ? `${viewer().name}@${ver}` : null;
  presence.setAt({ page: 'view', tab: null, peek: null, art, thread });
}
// the threads at once; /api/data at most once every 3 s, a change inside the window read at its end,
// after any read in flight (load() takes one at a time)
export function presChanged() {
  tlRefresh();
  if (viewer() || PRES.dataTimer) return;
  const data = () => { PRES.dataTimer = null; PRES.dataAt = Date.now(); Promise.resolve(dataBoot.loading).catch(() => {}).then(() => load()); };
  const wait = PRES.dataAt + PRES_DATA_MS - Date.now();
  if (wait <= 0) data();
  else PRES.dataTimer = setTimeout(data, wait);
}
// on a change of the hub frame's visibility (the term-js listener): the shell reads it again
export function presVisibility() {
  presence.recheck();
}
// changed, and a welcome after a drop (what changed meanwhile, now), call presChanged inside the socket's
// handler; the first here already has the viewer's parts; a viewer tab counts as shown when seen, framed or not
export function presStart() {
  // kit-1764: index.html's presenceSmallFaces runs as the page's script loads, before this; here, now
  startPresenceSmallFaces();
  presence.onChanged(presChanged);
  presence.onLive(({ again }: Loose) => { if (again) presChanged(); });
  presHere();
  presence.start({ routes: SHELL_ROUTES, framed: viewer() ? 'shown' : 'hub' });
}
/* presence-hooks end */
