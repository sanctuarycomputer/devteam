// kit-1766: the terminal tabs' scrollback (index.html's term-js lines, #1210), as index.html has it, with types and
// exports. term.ts calls it from its draw, its screens and its wheel listener.
import { termLive, termPaint, termTab } from './term';
// `Loose` is `any`: index.html's values have no declared types. A cast is a type only.
type Loose = any;

// ---- the scrollback (kit-800; terminal@1 §7): the wheel past the top of the screen reads the history above it ----
// xterm keeps the lines in its own scrollback, above the screen each paint draws: a wheel up at the top reads the 500
// lines above the oldest held (TERM_HIST.count) and writes the scrollback anew; a new screen while history is held
// first reads the lines above it and adds the ones that scrolled off since, so the history meets the screen with no
// line twice or missed. At tmux's history limit the numbers shift with every line that drops off the top, so where
// held lines sit is found by their text: the last (or first) TERM_HIST.overlap held lines are read again with each
// read, and the read's lines are matched against them. At most TERM_HIST.keep lines are held; xterm's scrollback is
// TERM_HIST.rows rows, so lines that wrap aren't trimmed from under the held ones.
export const TERM_HIST = { count: 500, keep: 5000, rows: 10000, overlap: 32 };
// Lines a[i, i + n) equal b[j, j + n).
const termSame = (a: Loose, i: Loose, b: Loose, j: Loose, n: Loose) => { for (let k = 0; k < n; k++) if (a[i + k] !== b[j + k]) return false; return true; };
// One history read: the lines, or null for any failure (a refusal, a pane not the screen's, a bad answer).
async function termHistRead(w: Loose, before: Loose, count: Loose, pane: Loose) {
  let r: Loose = null, j: Loose = null;
  try { r = await fetch(`/api/term/${w}/history?before=${before}&count=${count}`, { cache: 'no-store' }); j = await r.json().catch(() => null); } catch { r = null; }
  if (!r?.ok || j?.v !== 1 || j.pane !== pane || !Array.isArray(j.lines) || j.lines.length > count || !j.lines.every((l: Loose) => typeof l === 'string')) return null;
  // fewer lines than history_size says are above before: the history was cleared or cut under the read
  if (!Number.isInteger(j.history_size) || j.history_size < before) return null;
  return j.lines;
}
// The scrollback let go: the next paint clears it.
export function termHistDrop(w: Loose) { const s = termTab(w); s.hist = null; s.pre = null; s.full = true; s.at = null; }
// The held lines' first line number: `to` (the line after the last held) is the only number kept, in the newest
// read's numbering, so a shift found by one read is never counted again by the next.
const termHistTop = (h: Loose) => h.to - h.lines.length;
// Where the held lines b[0, n) sit in the read a: the one place, -1 for none, -2 for more than one (a repeated run).
const termOlderAt = (a: Loose, b: Loose, n: Loose) => { let p = -1; for (let i = a.length - n; i >= 0; i--) if (termSame(a, i, b, 0, n)) { if (p >= 0) return -2; p = i; } return p; };
// A wheel up at the top: the lines above the oldest held (above the screen, the first time).
export async function termOlder(w: Loose) {
  const s = termTab(w), sc = s.screen, h = s.hist;
  if (!s.term || s.histBusy || h?.done || sc?.state !== 'live' || !termLive(w) || (h && h.pane !== sc.pane)) return;
  let have = h ? Math.min(TERM_HIST.overlap, h.lines.length) : 0, got: Loose = null, p = -1;
  const ask = () => { const before = h ? termHistTop(h) + have : sc.history_size; return [before, Math.min(TERM_HIST.count, before, TERM_HIST.keep - (h?.lines.length ?? 0) + have)]; };
  let [before, count] = ask();
  if (count <= have) { if (h) h.done = true; return; }
  s.histBusy = true;
  for (;;) {
    got = await termHistRead(w, before, count, sc.pane);
    if (!got || !h || s.hist !== h || s.screen?.pane !== sc.pane) break;
    // the held first lines sit at the read's end, or higher by d when d lines dropped off the top since. A held top
    // that repeats (a run of blank lines, say) matches at more than one place: read again with twice the held lines
    // until one place is left; when no more fit, the older lines stop there (p stays -2), none doubled
    p = termOlderAt(got, h.lines, have);
    if (p !== -2 || have === h.lines.length) break;
    have = Math.min(h.lines.length, have * 2);
    [before, count] = ask();
    if (count <= have) break;
  }
  s.histBusy = false;
  // the owner's place, in rows from the buffer's end: lines written above it don't move it
  const b = s.term.buffer.active, fromEnd = b.length - b.viewportY;
  if (s.hist !== h || s.screen?.pane !== sc.pane) { /* let go, or a new pane, while it was out */ }
  else if (!got) { if (h) termHistDrop(w); }
  else if (!h) {
    // the first read: the lines right above the screen it was asked from, numbered from its history_size
    s.hist = { pane: sc.pane, to: before, lines: got, done: before - got.length === 0 };
    s.full = true; s.at = fromEnd;
    // a newer screen drawn while it was out (no history held then, so no seam ran): its scrolled-off lines join now
    if (s.screen !== sc) s.seamAgain = true;
  } else if (p === -2) h.done = true;
  else if (p < 0) termHistDrop(w);
  else {
    h.lines = got.slice(0, p).concat(h.lines);
    h.to -= got.length - have - p;
    h.done = termHistTop(h) === 0 || h.lines.length >= TERM_HIST.keep;
    s.full = true; s.at = fromEnd;
  }
  if (s.seamAgain) { s.seamAgain = false; return void termSeam(w); }
  termPaint(w);
}
// A new screen while history is held: the lines above it, matched to the held last lines; the ones after those are
// the lines that scrolled off since, written to the scrollback's end with the screen. Below tmux's limit at least
// `least` scrolled off (history_size grew by that); at the limit history_size stays put, so the first read looks
// TERM_HIST.overlap lines further, and a miss reads the most one read holds before letting the history go.
export async function termSeam(w: Loose) {
  const s = termTab(w);
  if (s.histBusy) { s.seamAgain = true; return; }
  const h = s.hist, sc = s.screen;
  if (!h) return void termPaint(w);
  if (sc?.state !== 'live' || sc.pane !== h.pane) { termHistDrop(w); return void termPaint(w); }
  const hs = sc.history_size, have = Math.min(TERM_HIST.overlap, h.lines.length), least = Math.max(0, hs - h.to);
  const most = Math.min(hs, TERM_HIST.count);
  // nothing above the screen (the history cleared), or more scrolled off than one read holds: start again
  if (!hs || least + have > most) { termHistDrop(w); return void termPaint(w); }
  s.histBusy = true;
  let add: Loose = null;
  for (const count of [...new Set([Math.min(most, least + have + TERM_HIST.overlap), most])]) {
    const got = await termHistRead(w, hs, count, sc.pane);
    if (!got || s.hist !== h) break;
    for (let d = least; got.length - have - d >= 0; d++) if (termSame(got, got.length - have - d, h.lines, h.lines.length - have, have)) { add = got.slice(got.length - d); break; }
    if (add) break;
  }
  s.histBusy = false;
  if (s.hist !== h) { /* let go while it was out */ }
  else if (!add) termHistDrop(w);
  else {
    h.lines.push(...add);
    h.to = hs;
    if (h.lines.length > TERM_HIST.keep) { h.lines.splice(0, h.lines.length - TERM_HIST.keep); h.done = false; }
    s.pre = [...(s.pre ?? []), ...add];
  }
  if (s.seamAgain) { s.seamAgain = false; return void termSeam(w); }
  termPaint(w);
}
