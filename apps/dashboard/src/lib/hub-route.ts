// kit-1759: the dashboard's half of dashboard-shell@2 §10 (kit-268), index.html's hubRoutePost region as it has it now.
// Framed by the hub, it tells the hub where it is (hub-route) so the hub's own address names the view on screen, and
// it keeps the base the hub gives it (hub-base), which Copy link reads (kit-271). HUB_BASE is the last base accepted,
// HUB_ORIGIN the origin of the message that brought it: every hub-route goes to that origin alone, never '*', since a
// head may carry a file path. Only straight under the top window, by a parent on another origin, and never in the
// artifact viewer: anywhere else nothing is accepted, so nothing is posted.
// A lib module: it imports nothing and touches no window at import; bootData starts it (views/data/boot.ts).
// One change from the page's lines: the page wraps history.replaceState. The app's writes go through
// History.prototype.replaceState (replaceEntry, lib/shell-pop.ts), which a wrapper on the instance never sees, and
// Next's router patches the instance's own; so the wrapper is set on the prototype, posting after the original
// returns when it was passed a URL argument, as the page's args.length > 2.
type Win = Window & typeof globalThis;

export const hubRoute: { HUB_BASE: string | null; HUB_ORIGIN: string | null; HUB_SENT: string | null | undefined } = { HUB_BASE: null, HUB_ORIGIN: null, HUB_SENT: undefined };

// the head as it is now, once a base has been accepted: null over 2,048 characters (the hub then shows its bare
// key); nothing for an empty hash, or for the head last sent
export function postHead(win: Win = window): void {
  if (hubRoute.HUB_BASE === null || !hubRoute.HUB_ORIGIN || !win.location.hash) return;
  const head = win.location.hash.length > 2048 ? null : win.location.hash;
  if (head === hubRoute.HUB_SENT) return;
  hubRoute.HUB_SENT = head;
  try { win.parent.postMessage({ devteam: 'hub-route', head }, hubRoute.HUB_ORIGIN); } catch {}
}

// Returns its hub-base listener, for a hub-base that came before it was added (kit-1806): the caller runs that
// message through it, and the same guards decide. null where nothing is installed.
export function hubRouteStart(win: Win, { viewer }: { viewer: boolean }): ((ev: MessageEvent) => void) | null {
  if (viewer || win.parent !== win.top || win.parent === win) return null;
  // a hub-base, in §10's order: from the parent; an origin not this page's and not 'null'; the message; a base
  // that is a string of at most 2,048 characters, an http(s) URL with no user name or password. Anything else
  // leaves the last good base. The first one accepted posts the head at once.
  const onBase = (ev: MessageEvent) => {
    if (ev.source !== win.parent || ev.origin === win.location.origin || ev.origin === 'null') return;
    const m = ev.data;
    if (!m || typeof m !== 'object' || m.devteam !== 'hub-base') return;
    if (typeof m.base !== 'string' || m.base.length > 2048) return;
    let u: URL;
    try { u = new URL(m.base); } catch { return; }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return;
    const first = hubRoute.HUB_BASE === null;
    hubRoute.HUB_BASE = m.base;
    hubRoute.HUB_ORIGIN = ev.origin;
    if (first) postHead(win);
  };
  win.addEventListener('message', onBase);
  // every change of the hash: an assignment (after the router's own listener, so a legacy head it rewrites in
  // place is sent once, canonical), and every replaceState that passes a URL, by this one wrapper: so every site
  // that rewrites the hash posts, its own code unchanged. A call without a URL leaves it and posts nothing.
  win.addEventListener('hashchange', () => postHead(win));
  const proto = win.History.prototype;
  const replaceState = proto.replaceState;
  proto.replaceState = function (this: History, ...args: Parameters<History['replaceState']>) {
    const r = replaceState.apply(this, args);
    if (args.length > 2) postHead(win);
    return r;
  };
  return onBase;
}
