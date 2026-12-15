// kit-1767: the box strip on the page (kit-847, #1293's maximum workers), moved from hub.html's
// box-memory block statement for statement, with its comments. The rules are lib/hub-overview-box-health.ts. Its
// changes: `export `, the types, the shell's variables through hubShellState, and the read made root-absolute
// (`/${url}`: the hub is served at / and under /next), as memory.ts's. Its three stubs keep their regions, for
// kit-848, kit-849 and kit-850 to fill.
import { hubShellState as hs } from '../hub-shell/state';
import { BH_ASK_MS, BH_H, BH_W, BH_WK_H, bhMax, bhWorkersView, boxHealthAnswer, boxHealthPlan, boxHealthView } from '../../lib/hub-overview-box-health';
import type { BhTile } from '../../lib/hub-overview-box-health';
import { MEMORY_H, MEMORY_W, memoryView } from '../../lib/hub-overview-memory';
import { el } from './cards';
import { MEM, memorySvg } from './memory';
import { paintOverview } from './paint';
import { tlDraw } from '../hub-threads';

// The page's script is untyped JavaScript; an answer off /box-health.json or an element is any.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// ----- the strip on the page: the answer it holds, asking for it, and the section it draws ------------
// Which tile is open lives here, not in the DOM, so a repaint (the strip's own every 5 s, the Overview's
// every 10 s) keeps it open; a tick swaps only the strip's node, so a card's open ⋯ menu stays open.
export const BH: Loose = { answer: null, failed: false, route: null, whole: false, askedAt: 0, inFlight: false, open: null, started: false };
export const BH_TILES = ['cpu', 'mem', 'disk', 'io'];
export const bhShown = (): boolean => Boolean(BH.answer) && BH.route !== false;
export async function boxHealthTick(): Promise<void> {
  if (document.hidden || hs.selected !== hs.OVERVIEW) return;
  const url = boxHealthPlan(BH, Date.now());
  if (!url) return;
  const had = bhShown();
  BH.inFlight = true;
  BH.askedAt = Date.now();
  let status = 0, body: Loose = null;
  // a hub that never answers costs this ask, not every one after it
  const stop = new AbortController();
  const limit = setTimeout(() => stop.abort(), 20000);
  try {
    const r = await fetch(`/${url}`, { cache: 'no-store', signal: stop.signal });
    status = r.status;
    try { body = await r.json(); } catch { body = null; }
  } catch { status = 0; } finally { clearTimeout(limit); }
  Object.assign(BH, boxHealthAnswer(BH, url, status, body, Date.now()));
  // the strip before and after: only its node; one that came or went: the Overview; neither: nothing
  const has = bhShown();
  if (has && hs.ovBody.querySelector(':scope > .bh')) boxHealthPaint();
  else if (has || had) paintOverview();
  // an after= refused: the whole answer now, not in 5 s
  if (BH.whole && !BH.askedAt) return boxHealthTick();
}
// once, from memoryStart: an ask now, then one every 5 s; and Escape closes an open panel
export function boxHealthStart(): void {
  if (BH.started) return;
  BH.started = true;
  boxHealthTick();
  setInterval(boxHealthTick, BH_ASK_MS);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !BH.open || e.defaultPrevented || hs.selected !== hs.OVERVIEW) return;
    // as the memory line's: only from the strip or from nowhere, so an open ⋯ menu closes first
    const sec = hs.ovBody.querySelector(':scope > .bh');
    const at = document.activeElement;
    if (!sec || !(at === document.body || at === null || sec.contains(at))) return;
    const k = BH.open;
    BH.open = null;
    boxHealthPaint();
    hs.ovBody.querySelector(`:scope > .bh [data-tile="${k}"]`)?.focus({ preventScroll: true });
  });
}
// the strip's node swapped in place: the keyboard back where it was, then the pins follow the cards
export function boxHealthPaint(): void {
  const old = hs.ovBody.querySelector(':scope > .bh');
  if (!old) return;
  const at = old.contains(document.activeElement) ? (document.activeElement as Loose).dataset.k : null;
  const sec = boxHealthEl();
  if (!sec) return paintOverview();
  old.replaceWith(sec);
  if (at) ([...sec.querySelectorAll('[data-k]')] as Loose[]).find((e) => e.dataset.k === at)?.focus({ preventScroll: true });
  tlDraw();
}
// amber's mark: a warning triangle beside its word
export function bhMark(): Loose {
  const s = memorySvg('svg', { class: 'bh-mark', width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': 'true' });
  s.append(memorySvg('path', { d: 'M6 1 11.5 11H.5Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }), memorySvg('path', { d: 'M6 4.6v3M6 9.2v.4', stroke: 'currentColor', 'stroke-width': 1.3 }));
  return s;
}
export const bhAmber = (word: string): Loose => { const a = el('span', 'amber'); a.append(bhMark(), ` ${word}`); return a; };
export function bhTable(caption: string, rows: [string, string][]): Loose {
  const t = el('table');
  t.append(el('caption', '', caption));
  const body = el('tbody');
  for (const [k, v] of rows) { const tr = el('tr'); tr.append(el('td', '', k), el('td', 'n', v)); body.append(tr); }
  t.append(body);
  return t;
}
export function bhTile(t: BhTile): Loose {
  const b = el('button', 'bh-tile');
  b.type = 'button';
  b.dataset.k = `overview:bh:${t.k}`;
  b.dataset.tile = t.k;
  b.setAttribute('aria-expanded', String(BH.open === t.k));
  b.setAttribute('aria-controls', 'bh-open');
  const k = el('span', 'bh-k', t.name);
  if (t.amber) k.append(bhAmber(t.amber));
  const v = el('span', 'bh-v', t.value);
  v.append(' ', el('small', '', t.unit));
  const svg = memorySvg('svg', { viewBox: `0 0 ${BH_W} ${BH_H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  if (t.spark) svg.append(memorySvg('path', { d: t.spark, class: t.amber ? 'ln full' : 'ln', 'vector-effect': 'non-scaling-stroke' }));
  b.append(k, v, svg, el('span', 'bh-s', t.sub));
  b.onclick = () => { BH.open = BH.open === t.k ? null : t.k; boxHealthPaint(); };
  return b;
}
// the memory line's 24 hours, drawn as the line draws them (its gaps and its ceiling)
export function bhMemoryDay(): Loose {
  const v = memoryView(MEM.day, Date.now());
  if (!v) return el('p', 'dim', 'None');
  const spark = el('div', 'mem-spark');
  spark.setAttribute('aria-hidden', 'true');
  const svg = memorySvg('svg', { viewBox: `0 0 ${MEMORY_W} ${MEMORY_H}`, preserveAspectRatio: 'none' });
  for (const g of v.spark.gaps) svg.append(memorySvg('rect', { x: g.x, y: 0, width: Math.max(1, g.w), height: MEMORY_H, class: 'gap' }));
  if (v.spark.ceilY !== null) svg.append(memorySvg('line', { x1: 0, x2: MEMORY_W, y1: v.spark.ceilY, y2: v.spark.ceilY, class: 'ceil' }));
  svg.append(memorySvg('path', { d: v.spark.d, class: v.spark.full ? 'ws full' : 'ws', 'vector-effect': 'non-scaling-stroke' }));
  spark.append(svg);
  return spark;
}
export function bhPanel(v: NonNullable<ReturnType<typeof boxHealthView>>, k: string): Loose {
  const box = el('div', 'bh-open');
  box.id = 'bh-open';
  const side = el('div');
  if (k === 'cpu') {
    const p = v.panels.cpu, cores = el('div', 'bh-cores');
    cores.setAttribute('role', 'img');
    cores.setAttribute('aria-label', p.title);
    for (const x of p.cores) { const i = el('i'); i.style.setProperty('--h', `${x}%`); cores.append(i); }
    side.append(el('h3', '', p.title), cores);
    if (p.note) side.append(el('p', '', p.note));
    box.append(side, bhTable(p.caption, p.rows));
  } else if (k === 'mem') {
    side.append(el('h3', '', v.panels.mem.title), bhMemoryDay());
    box.append(side, bhTable(v.panels.mem.caption, v.panels.mem.rows));
  } else if (k === 'disk') {
    for (const t of v.panels.disk.tables) box.append(bhTable(t.caption, t.rows));
  } else {
    const p = v.panels.io;
    box.append(p.line ? el('p', '', p.line) : bhTable(p.caption, p.rows));
  }
  return box;
}
// the strip, or null with no answer to draw
export function boxHealthEl(): Loose {
  const v = boxHealthView(BH.answer, BH.failed);
  if (!v) return null;
  if (!BH_TILES.includes(BH.open)) BH.open = null;
  const sec = el('section', 'bh');
  sec.setAttribute('aria-label', 'Box health');
  const lead = el('div', 'bh-lead');
  const words = el('p', 'bh-words');
  if (v.lead.big) {
    const big = el('b', v.lead.amber ? 'bh-big amber' : 'bh-big');
    if (v.lead.amber) big.append(bhMark(), ' ');
    big.append(v.lead.big);
    words.append(big, el('br'));
  }
  words.append(el('span', 'dim', v.lead.words));
  if (v.lead.asOf) words.append(' ', el('span', 'bh-asof', v.lead.asOf));
  lead.append(words);
  const mx = bhMax(BH.answer);
  if (mx) {
    const box = el('div', 'bh-max');
    box.append(el('b', 'bh-big', mx.big), el('br'), el('span', 'dim', mx.words));
    if (mx.suggest.length) {
      const ul = el('ul', 'bh-tips');
      ul.setAttribute('aria-label', 'To run more workers');
      for (const t of mx.suggest) ul.append(el('li', '', t));
      box.append(ul);
    }
    const wk = bhWorkersView(BH.answer);
    if (wk) {
      const fig = el('figure', 'bh-wk');
      const svg = memorySvg('svg', { viewBox: `0 0 ${BH_W} ${BH_WK_H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': wk.label });
      for (const [k, cls] of [['next', 'wk-next'], ['max', 'wk-max'], ['actual', 'wk-act']] as const) if (wk[k]) svg.append(memorySvg('path', { d: wk[k], class: cls, 'vector-effect': 'non-scaling-stroke' }));
      const cap = el('figcaption');
      for (const [cls, t] of wk.legend) cap.append(el('span', cls, t));
      fig.append(svg, cap);
      box.append(fig);
    }
    lead.append(box);
  }
  const whatIf = boxHealthWhatIfEl(BH.answer);
  if (whatIf) lead.append(whatIf);
  const tiles = el('div', 'bh-tiles');
  for (const t of v.tiles) tiles.append(bhTile(t));
  sec.append(lead, tiles);
  if (BH.open) sec.append(bhPanel(v, BH.open));
  for (const part of [boxHealthClaudeEl(BH.answer), boxHealthPoolEl(BH.answer)]) if (part) sec.append(part);
  if (v.foot.length) { const foot = el('div', 'bh-foot'); for (const x of v.foot) foot.append(el('span', '', x)); sec.append(foot); }
  return sec;
}
/* box-health-whatif start */
// kit-850's what-if stepper, beside the lead: a node, or null to leave the place empty
export function boxHealthWhatIfEl(answer: Loose): Loose { return null; }
/* box-health-whatif end */
/* box-health-claude start */
// kit-848's Claude capacity, after the open panel: a node, or null
export function boxHealthClaudeEl(answer: Loose): Loose { return null; }
/* box-health-claude end */
/* box-health-pool start */
// kit-849's worker pool, after Claude capacity: a node, or null
export function boxHealthPoolEl(answer: Loose): Loose { return null; }
/* box-health-pool end */
