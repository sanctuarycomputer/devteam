// kit-1079 (apps-src@3, a use of src/instrumentation-client.ts): the hub's first frame messages, kept from before
// the page hydrates until bootTerminal() takes them. The hub posts hub-base and hub-visible on the frame's load
// event (hub.html:1051, 1351-1358, 1486-1491), which can come before the terminal's chunk runs; index.html's
// listener is in by then. This listener keeps a framed page's devteam hub-base and hub-visible events, as they
// came, and does nothing else: no fetch, no poll, no socket. bootTerminal() takes them once (takeEarly), removes
// it, and runs each through its own listener, whose guards decide. A top-level page adds no listener and keeps
// nothing (the browser view, kit-1783).
// kit-1806: the last hub-base is also kept apart, for the hub route (lib/hub-route.ts), which starts in bootData():
// earlyHubBase() gives it, before takeEarly() or after, and it is never cleared. bootData() runs before
// bootTerminal() (their order in views/shell/index.tsx), so the route listens before this listener goes: no gap.

const MAX = 64; // the most kept; past it the oldest goes

let kept: MessageEvent[] | null = [];
let base: MessageEvent | null = null; // the last hub-base kept

function keep(ev: MessageEvent) {
  if (!kept || window.parent === window || ev.source !== window.parent) return;
  const m = ev.data;
  if (!m || typeof m !== 'object' || (m.devteam !== 'hub-base' && m.devteam !== 'hub-visible')) return;
  if (m.devteam === 'hub-base') base = ev;
  kept.push(ev);
  if (kept.length > MAX) kept.shift();
}

if (typeof window !== 'undefined' && window.parent !== window) window.addEventListener('message', keep);

/** The events kept so far, oldest first, once: later calls get none, and nothing more is kept. */
export function takeEarly(): MessageEvent[] {
  const k = kept ?? [];
  kept = null;
  if (typeof window !== 'undefined') window.removeEventListener('message', keep);
  return k;
}

/** The last hub-base kept before the page booted, or null, as it came: whoever asks runs its own guards on it. */
export function earlyHubBase(): MessageEvent | null {
  return base;
}
