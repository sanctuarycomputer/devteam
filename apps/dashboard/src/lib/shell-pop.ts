// The page's Back gate (kit-1100). index.html runs its own popstate handlers, and nothing else listens. Here
// Next's app router listens too, and on a popstate whose state is set but isn't its own (no __NA), which is
// every entry the page stamps ({ page, depth, openedHere }), it reloads the page. The gate runs the views'
// handlers, in the order they registered, and then, on an entry the page stamped, hides that state from the
// listeners after it: Next returns on a falsy state, and a later listener still runs. Entries Next wrote, and
// entries with no state, reach Next unchanged. views/shell/pop.ts makes the page's one gate and adds its
// listener before Next's (src/instrumentation-client.ts, apps-src@3); test/apps-dashboard-pop.test.mjs.

type Handler = (e: PopStateEvent) => void;

// a page entry: any state but none and Next's own; a non-object has no __NA
export const pageEntry = (state: unknown): boolean => state != null && !(state as { __NA?: unknown }).__NA;

export function popGate(): { onPop: (fn: Handler) => void; run: (e: PopStateEvent) => void } {
  // one list in registration order: Chrome runs window's listeners in that order, capture or not, so
  // index.html's three run data's two (index.html:8159, 8160), then attachments' (index.html:8689)
  const handlers: Handler[] = [];
  return {
    onPop(fn) { handlers.push(fn); },
    run(e) {
      for (const fn of [...handlers]) {
        // a handler that throws doesn't stop the rest; its error still reaches the page's error reporting
        try { fn(e); } catch (err) { globalThis.setTimeout(() => { throw err; }, 0); }
      }
      // PopStateEvent's state is a getter on its prototype: an own property shadows it for the listeners after
      if (pageEntry(e.state)) Object.defineProperty(e, 'state', { value: null, configurable: true });
    },
  };
}

// The page's own history writes, past Next's patch: Next's app router replaces history.replaceState with its
// own, which copies its __NA and tree into the page's stamps and restores its router on every URL the page
// passes. index.html writes plain stamps, and so does this, through History.prototype's method.
export function replaceEntry(state: unknown, unused: string, url?: string | URL | null): void {
  History.prototype.replaceState.call(history, state, unused, url);
}
