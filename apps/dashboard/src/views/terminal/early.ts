// kit-1079 (apps-src@3, a use of src/instrumentation-client.ts): the hub's first frame messages, kept from before
// the page hydrates until bootTerminal() takes them. The hub posts hub-base and hub-visible on the frame's load
// event (hub.html:1051, 1351-1358, 1486-1491), which can come before the terminal's chunk runs; index.html's
// listener is in by then. This listener keeps a framed page's devteam hub-base and hub-visible events, as they
// came, and does nothing else: no fetch, no poll, no socket. bootTerminal() takes them once (takeEarly), removes
// it, and runs each through its own listener, whose guards decide. A top-level page adds no listener and keeps
// nothing (the browser view, kit-1783).

const MAX = 64; // the most kept; past it the oldest goes

let kept: MessageEvent[] | null = [];

function keep(ev: MessageEvent) {
  if (!kept || window.parent === window || ev.source !== window.parent) return;
  const m = ev.data;
  if (!m || typeof m !== 'object' || (m.devteam !== 'hub-base' && m.devteam !== 'hub-visible')) return;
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
