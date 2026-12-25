// page-parts@1 (kit-1759): what a project's tab and Inbox stat count, filled by kit-1768: hub.html's countsOf and the
// rules of a frame's hub-counts, moved as they are with types. Its message listener is hubCounts in boot.ts. No import:
// test/apps-page-seam.test.mjs loads this file as it is.
// `Loose` is `any`: hub.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

// A project's Inbox number and open threads, as its own dashboard in its frame counts them (hub-counts, kit-286):
// the frame tells the hub whenever they change, and again with its reads, so the tab agrees with the page under
// it at once rather than with a hello up to 10 s old. Taken only from that project's frame window, on its
// project's origin, as { inbox, threads: { you, waiting, ready[, with] } } in whole numbers; anything else is
// ignored. Kept for FRAME_HOLD_MS after the last post, and while the page stays shown; then the list's counts.
export const FRAME_HOLD_MS = 30000;
const COUNT_MAX = 1000000;
const countN = (v: Loose) => Number.isInteger(v) && v >= 0 && v <= COUNT_MAX;
// the message's counts are in that shape
export function countsShaped(m: Loose): boolean {
  const th = m.threads;
  return !(!countN(m.inbox) || !th || typeof th !== 'object' || Array.isArray(th) || !['you', 'waiting', 'ready'].every((k) => countN(th[k])) || (th.with !== undefined && !countN(th.with)));
}
// what a project's tab and Inbox stat count: its frame's, while they hold, else its list's
export function countsOf(it: Loose): Loose {
  const f = it.fc;
  return f && it.frame && Date.now() - f.at < FRAME_HOLD_MS ? { ...it.x, inbox: f.inbox, threads: f.threads } : it.x;
}
// two of countsOf's answers, the same in every number they draw
export const sameCounts = (a: Loose, b: Loose) => a.inbox === b.inbox && ['you', 'waiting', 'ready', 'with'].every((k) => a.threads?.[k] === b.threads?.[k]);
