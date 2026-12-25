// kit-1009: the page's part of the box's memory, moved from hub.html (H:1815-1925 at 38e0ef29) statement for
// statement, with its comments: MEM, the tick, its start, and the section it draws. The pure part is
// lib/hub-overview-memory.ts. Its changes: `export `, the types, the shell's variables through hubShellState,
// the read made root-absolute (`/${url}`: the hub is served at / and under /next) and memoryTick's name kept.
import { hubShellState as hs } from '../hub-shell/state';
import { MEMORY_ASK_MS, MEMORY_H, MEMORY_W, memoryAnswer, memoryPlan, memoryView } from '../../lib/hub-overview-memory';
import { bhShown, boxHealthEl, boxHealthStart } from './box-health';
import { el } from './cards';
import { paintOverview } from './paint';

// The page's script is untyped JavaScript; a hello, a list entry or an element is any, as data's modules type it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// ----- the page's part: the day it holds, asking for it, and the section it draws ----------------
// The table's open state lives here, not in the DOM, so the 10 s redraw (paintOverview rebuilds the
// page whole) keeps it open.
export const MEM = { day: [] as Loose[], askedAt: 0, inFlight: false, open: false, started: false };
export async function memoryTick(): Promise<void> {
  if (document.hidden) return;
  const url = memoryPlan(MEM, Date.now());
  if (!url) return;
  MEM.inFlight = true;
  MEM.askedAt = Date.now();
  let status = 0, body: Loose = null;
  // a hub that never answers costs this ask, not every one after it
  const stop = new AbortController();
  const limit = setTimeout(() => stop.abort(), 20000);
  try {
    const r = await fetch(`/${url}`, { cache: 'no-store', signal: stop.signal });
    status = r.status;
    try { body = await r.json(); } catch { body = null; }
  } catch { status = 0; } finally { clearTimeout(limit); }
  Object.assign(MEM, memoryAnswer(MEM, url, status, body, Date.now()));
  paintOverview();
  // an after refused (the page slept past 6 hours): the day again now, not in a minute
  if (status === 400 && !MEM.day.length && !MEM.askedAt) return memoryTick();
}
// the built page's minifier renames functions; the interval's is still memoryTick (spec, compat differences)
Object.defineProperty(memoryTick, 'name', { value: 'memoryTick' });
// once, from draw: the day at once, then a tick a minute; and Escape closes the table
export function memoryStart(): void {
  if (MEM.started) return;
  MEM.started = true;
  memoryTick();
  setInterval(memoryTick, MEMORY_ASK_MS);
  // the box strip asks on its own clock (kit-847)
  boxHealthStart();
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !MEM.open || e.defaultPrevented || hs.selected !== hs.OVERVIEW) return;
    // only from the line itself or from nowhere: the ⋯ menu's own Escape runs first and puts the
    // keyboard on its ⋯, and the fleet switch's confirm Escape is preventDefault'ed, so one Escape
    // closes one thing. (A ⋯ whose card went away leaves the keyboard on body: then both close.)
    const sec = hs.ovBody.querySelector('.mem');
    const at = document.activeElement;
    if (!sec || !(at === document.body || at === null || sec.contains(at))) return;
    MEM.open = false;
    paintOverview();
    hs.ovBody.querySelector('.mem-open')?.focus({ preventScroll: true });
  });
}
export const MEMORY_SVG_NS = 'http://www.w3.org/2000/svg';
export function memorySvg(tag: string, attrs: Record<string, unknown>): Loose {
  const n = document.createElementNS(MEMORY_SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}
export function memoryTable(caption: string, rows: Loose) {
  const t = document.createElement('table');
  t.append(el('caption', '', caption));
  const body = document.createElement('tbody');
  for (const r of rows) {
    const tr = el('tr', r.sub ? 'sub' : '');
    if (r.title) tr.title = r.title;
    const share = el('td', 'share');
    if (!r.sub) { const bar = el('span'); bar.style.width = `${Math.max(2, r.share)}%`; share.append(bar); }
    tr.append(el('td', '', r.name), el('td', 'n', `${r.gb} GB`), share);
    body.append(tr);
  }
  t.append(body);
  return t;
}
// the section under the head: the box strip when the hub gives box health (kit-847), else the memory
// line, or null with no reading to show
export function memoryEl(): Loose {
  if (bhShown()) { const strip = boxHealthEl(); if (strip) return strip; }
  const v = memoryView(MEM.day, Date.now());
  if (!v) return null;
  if (!v.kinds) MEM.open = false;
  const sec = el('section', `mem${v.bar?.full ? ' full' : ''}`);
  sec.setAttribute('aria-label', 'Memory on this machine');
  const row = el('div', 'mem-row');
  if (v.bar) {
    const bar = el('div', 'mem-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', v.label);
    const fill = el('i');
    fill.style.width = `${(v.bar.share * 100).toFixed(2)}%`;
    bar.append(fill);
    if (v.bar.ceiling !== null) { const c = el('span', 'ceil'); c.style.left = `${v.bar.ceiling * 100}%`; bar.append(c); }
    row.append(bar);
  }
  const words = el('div', 'mem-words', v.line);
  if (v.tail) { words.append(' · '); words.append(el('span', v.tail.tone, v.tail.text)); }
  row.append(words);
  const spark = el('div', 'mem-spark');
  spark.setAttribute('aria-hidden', 'true');
  const svg = memorySvg('svg', { viewBox: `0 0 ${MEMORY_W} ${MEMORY_H}`, preserveAspectRatio: 'none' });
  const hm = (at: unknown) => String(at).slice(11, 16);
  for (const g of v.spark.gaps) { const r = memorySvg('rect', { x: g.x, y: 0, width: Math.max(1, g.w), height: MEMORY_H, class: 'gap' }); r.append(memorySvg('title', {})); r.firstChild.textContent = `No readings from ${hm(g.from)} to ${hm(g.to)}`; svg.append(r); }
  if (v.spark.ceilY !== null) svg.append(memorySvg('line', { x1: 0, x2: MEMORY_W, y1: v.spark.ceilY, y2: v.spark.ceilY, class: 'ceil' }));
  svg.append(memorySvg('path', { d: v.spark.d, class: v.spark.full ? 'ws full' : 'ws', 'vector-effect': 'non-scaling-stroke' }));
  spark.append(svg);
  row.append(spark);
  sec.append(row);
  if (v.kinds) {
    const b = el('button', 'mem-open', MEM.open ? 'Hide' : 'What holds it');
    b.type = 'button';
    b.dataset.k = 'overview:memory';
    b.setAttribute('aria-expanded', String(MEM.open));
    b.setAttribute('aria-controls', 'mem-holds');
    b.onclick = () => { MEM.open = !MEM.open; paintOverview(); };
    row.append(b);
    const holds = el('div', 'mem-holds');
    holds.id = 'mem-holds';
    holds.hidden = !MEM.open;
    holds.append(memoryTable('By kind', v.kinds), memoryTable('By project', v.projects));
    sec.append(holds);
  }
  return sec;
}
