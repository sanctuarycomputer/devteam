// thread-parts@1 (kit-1758): the session behind a thread, and a reply as it is written, filled by kit-1769 (index.html's
// tlSessionDraw and its listeners, and qt-stream's tlDot).
//   tlSessions(map)    unfilled: null. The read's sessions, as TL.sessions has them: null keeps pointing (a Shift-click) and
//                      the composer's spot as before the seam, since nothing would show the spot
//   tlSessionDraw(t)   unfilled: nothing
//   tlDot(t)           unfilled: today's: whether tlTyping draws something
//   bootSessionLine()  unfilled: nothing; the listeners, run once by thread's client
// A port reads its imports inside its functions, never at load: the seam tests load a part with its imports faked
// (test/lib/load-part.mjs), and a fake read at load fails its case.
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['tlSessions', 'tlSessionDraw', 'tlDot', 'bootSessionLine'];

// today's dot needs tlTyping, which views/thread/wire.ts gives: a view of its own is never imported here
const wired: { tlTyping: Loose } = { tlTyping: () => '' };
// kept exported once filled: views/thread/wire.ts calls it
export function wireSessionLine(o: { tlTyping: Loose }) { Object.assign(wired, o); }

export function tlSessions(_map?: Loose): Loose { return null; }
export function tlSessionDraw(_t?: Loose): void {}
export function tlDot(t?: Loose): boolean { return !!t && !!wired.tlTyping(t); }
export function bootSessionLine(): void {}
