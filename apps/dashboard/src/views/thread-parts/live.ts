// thread-parts@1 (kit-1758): the mark on what someone else just changed, filled by kit-1765 (index.html's live region).
//   liveIs(key)      unfilled: false   key: u:<turn id> or t:<thread id>
//   liveSettle()     unfilled: nothing
//   liveFlashSoon()  unfilled: nothing
//   bootLive()       unfilled: nothing; the region's load statements, run once by thread's client
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['liveIs', 'liveSettle', 'liveFlashSoon', 'bootLive'];

export function liveIs(_key?: Loose): boolean { return false; }
export function liveSettle(): void {}
export function liveFlashSoon(): void {}
export function bootLive(): void {}
