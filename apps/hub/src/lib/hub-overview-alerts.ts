// kit-1009: the hub's alert rules, moved from hub.html (ruling m-20261129-025324977): T_UNSAFE and tLine
// (H:2581-2582 at 38e0ef29), lessBox, boxAlertNow and ownAlert (H:3248-3266), statement for statement. Their only
// changes are `export `, the types, and items and BOXMEM made parameters (the shell's items, the Overview's
// hubOverviewState.BOXMEM). Pure: no import, no DOM, nothing run at load but T_UNSAFE's RegExp; compiled to
// lib-dist/lib/hub-overview-alerts.js. kit-1011 imports these for the tabs' alerts and Threads' lines.

// what a hello says of its alerts: its own, and the box's when its kit reports it apart
export type AlertHello = { alert?: unknown; box_alert?: unknown };
// the shell's projects by URL, each with its latest hello
export type AlertItems = Map<string, { x: AlertHello }>;
// what the box's alert text is now, and what it was until no tab folds it any more
export type BoxMem = { now: string | null; was: string | null };

// hub-overview-rules.ts keeps a copy of these two lines, the same text (ruling m-20261129-043157380; hub-overview.test.mjs compares them)
export const T_UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
export const tLine = (s: unknown, n: number): string => { const x = String(s ?? '').replace(T_UNSAFE, ' ').replace(/\s+/g, ' ').trim(); const c = x.slice(0, n); return /[\ud800-\udbff]$/.test(c) ? c.slice(0, -1) : c; };
export function lessBox(a: string | null, box: string | null): string | null {
  if (!a || !box) return a || null;
  if (a === box) return null;
  return a.endsWith(` · ${box}`) ? a.slice(0, -(box.length + 3)).trim() || null : a;
}
export function boxAlertNow(items: AlertItems, mem: BoxMem): string | null {
  let now: string | null = null;
  for (const it of items.values()) if (typeof it.x.box_alert === 'string' && it.x.box_alert.trim()) { now = it.x.box_alert.trim(); break; }
  if (now !== mem.now) { if (mem.now) mem.was = mem.now; mem.now = now; }
  const was = mem.was;
  if (was && (was === now || ![...items.values()].some((it) => typeof it.x.alert === 'string' && lessBox(it.x.alert.trim(), was) !== it.x.alert.trim()))) mem.was = null;
  return now;
}
export function ownAlert(x: AlertHello, items: AlertItems, mem: BoxMem): string | null {
  if (typeof x.alert !== 'string' || !x.alert.trim()) return null;
  const box = typeof x.box_alert === 'string' && x.box_alert.trim() ? x.box_alert.trim() : boxAlertNow(items, mem);
  const own = lessBox(x.alert.trim(), box);
  return mem.was ? lessBox(own, mem.was) : own;
}
