// kit-1009: the box's memory, the pure part of hub.html's box-memory block (H:1691-1814 at 38e0ef29), moved
// statement for statement, with its comments. Its only changes are `export ` before each top-level declaration
// and the types. Pure: no import, no DOM, nothing run at load but its values; compiled to
// lib-dist/lib/hub-overview-memory.js. The page's part (MEM and the memory* functions after it) is
// views/hub-overview/memory.ts.

// The page's script is untyped JavaScript; a reading off /memory.json is any.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// The block calls Object.hasOwn (ES2022), which every browser the hub supports has; the lib's ES2020 types
// lack it, so it is declared here, as a type only.
declare global {
  interface ObjectConstructor { hasOwn(o: object, k: PropertyKey): boolean; }
}

export const MEMORY_GB = 2 ** 30; // "48 GB" is the box's 51539607552-byte cap
export const MEMORY_DAY_MS = 864e5;
export const MEMORY_ASK_MS = 60000; // the day once, then what's newer at most once a minute
export const MEMORY_GAP_MS = 600000; // past 6 hours readings come 5 minutes apart: a gap is two missed
export const MEMORY_AHEAD_MS = 600000; // a reading further ahead of the clock than this doesn't set now
export const MEMORY_W = 360, MEMORY_H = 34;
export const MEMORY_KIND_WORDS: Record<string, string> = { agent: 'Agents', browser: 'Browsers', install: 'Installs', devteam: 'devteam\'s own processes', node: 'Other node', other: 'Other' };
export const MEMORY_SUB_WORDS: Record<string, string> = { dashboard: 'Project dashboards', hello: 'Dashboard status checks', 'dashboard-data': 'Dashboard page data', 'accounts-tick': 'Session restarts', wait: 'Supervisors waiting', gate: 'Test and check runs' };
export const memoryMap = (v: Loose): boolean => v !== null && typeof v === 'object' && !Array.isArray(v);
export const memoryBytes = (v: Loose): Loose => (Number.isSafeInteger(v) && v >= 0 ? v : null);
// a reading the page can draw: its time, and a whole working set; anything else is skipped
export const memoryTime = (r: Loose): number | null => {
  if (!memoryMap(r) || typeof r.at !== 'string' || memoryBytes(r.working_set) === null) return null;
  const t = Date.parse(r.at);
  return Number.isFinite(t) ? t : null;
};
export const memoryGb = (b: number): string => (b / MEMORY_GB).toFixed(1);
export const memoryCap = (b: number): string => (Number.isInteger(b / MEMORY_GB) ? String(b / MEMORY_GB) : memoryGb(b));
export const memoryPlural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
// the valid readings as [time, reading], oldest first, one per instant (the later one given wins)
export function memoryTimed(list: Loose): [number, Loose][] {
  const by = new Map<number, Loose>();
  for (const r of Array.isArray(list) ? list : []) { const t = memoryTime(r); if (t !== null) by.set(t, r); }
  return [...by.entries()].sort((a, b) => a[0] - b[0]);
}
// the view's now: the browser's clock, or the newest reading when the box's clock is ahead of it
// (by at most MEMORY_AHEAD_MS: one reading stamped far ahead doesn't push the day out of the window)
export function memoryNow(readings: Loose, clock: number): number {
  let now = clock;
  for (const [t] of memoryTimed(readings)) if (t > now && t <= clock + MEMORY_AHEAD_MS) now = t;
  return now;
}
export function memoryAgo(ms: number): string {
  const min = Math.max(1, Math.floor(ms / 60000));
  return min < 60 ? memoryPlural(min, 'minute') : memoryPlural(Math.floor(min / 60), 'hour');
}
export function memoryKinds(r: Loose) {
  if (!memoryMap(r.kinds)) return null;
  const rss = (k: string) => (memoryMap(r.kinds[k]) ? memoryBytes(r.kinds[k].rss) : null);
  const top = Object.keys(MEMORY_KIND_WORDS).filter((k) => rss(k) !== null).map((k) => ({ k, b: rss(k) })).sort((a, b) => b.b - a.b);
  const total = top.reduce((a, x) => a + x.b, 0);
  const row = (name: string, b: number, title = '', sub = false) => ({ name, gb: memoryGb(b), share: total ? Math.round((b / total) * 100) : 0, title, sub });
  const rows: { name: string; gb: string; share: number; title: string; sub: boolean }[] = [];
  for (const { k, b } of top) {
    rows.push(row(MEMORY_KIND_WORDS[k], b));
    if (k !== 'devteam') continue;
    // devteam's own, split by subcommand: the plain names, then every other subcommand and what the
    // split doesn't cover; a subcommand shows only in a title
    const split: Loose[] = memoryMap(r.devteam) ? Object.entries(r.devteam).map(([s, e]: [string, Loose]) => [s, memoryMap(e) ? memoryBytes(e.rss) : null]).filter(([, v]) => v !== null) : [];
    const named = split.filter(([s]) => Object.hasOwn(MEMORY_SUB_WORDS, s)).sort((a, c) => c[1] - a[1]);
    const others = split.filter(([s]) => !Object.hasOwn(MEMORY_SUB_WORDS, s)).sort((a, c) => c[1] - a[1]);
    for (const [s, v] of named) rows.push(row(MEMORY_SUB_WORDS[s], v, `devteam.mjs ${s}`, true));
    const rest = others.reduce((a, [, v]) => a + v, 0) + Math.max(0, b - split.reduce((a, [, v]) => a + v, 0));
    if (rest > 0) rows.push(row('Other devteam commands', rest, others.map(([s]) => s).filter((s) => /^[a-z][a-z0-9-]*$/.test(s)).map((s) => `devteam.mjs ${s}`).join(', '), true));
  }
  return rows;
}
export function memoryProjects(r: Loose) {
  const list = (memoryMap(r.projects) ? Object.entries(r.projects) : []).map(([name, p]: [string, Loose]) => ({ name: String(name).slice(0, 64), b: memoryMap(p) ? memoryBytes(p.rss) ?? 0 : 0, s: memoryMap(p) && Number.isSafeInteger(p.sessions) && p.sessions > 0 ? p.sessions : 0 }));
  list.sort((a, b) => b.b - a.b || a.name.localeCompare(b.name));
  const total = list.reduce((a, x) => a + x.b, 0);
  return list.map((x) => ({ name: x.s ? `${x.name} · ${memoryPlural(x.s, 'session')}` : x.name, gb: memoryGb(x.b), share: total ? Math.round((x.b / total) * 100) : 0, title: '', sub: false }));
}
// what the Overview draws from the readings it has, or null when there is nothing to draw
export function memoryView(readings: Loose, clock: number) {
  const now = memoryNow(readings, clock);
  const day = memoryTimed(readings).filter(([t]) => t >= now - MEMORY_DAY_MS && t <= now);
  if (!day.length) return null;
  const [, r] = day[day.length - 1];
  const ws = r.working_set;
  const max = Number.isSafeInteger(r.max) && r.max > 0 ? r.max : null;
  const c = max && typeof r.ceiling === 'number' && r.ceiling > 0 && r.ceiling <= 1 ? r.ceiling : null;
  const full = c !== null && ws >= c * max;
  const s = Number.isSafeInteger(r.sessions) && r.sessions >= 0 ? r.sessions : null;
  const per = s ? ` · ${(ws / MEMORY_GB / s).toFixed(2)} GB a session · ${memoryPlural(s, 'session')}` : s === 0 ? ' · 0 sessions' : '';
  const line = max ? `Memory ${memoryGb(ws)} of ${memoryCap(max)} GB${per}` : `Memory ${memoryGb(ws)} GB in use${per}`;
  const label = max ? `${memoryGb(ws)} of ${memoryCap(max)} GB in use${c !== null ? `; new work waits at ${memoryGb(c * max)} GB` : ''}` : `${memoryGb(ws)} GB in use`;
  // the sparkline: 24 hours to now across, 0 to the cap up (the day's largest without one)
  const scale = max ?? Math.max(1, ...day.map(([, x]) => x.working_set));
  const x = (t: number) => ((t - (now - MEMORY_DAY_MS)) / MEMORY_DAY_MS) * MEMORY_W;
  const y = (v: number) => MEMORY_H - 2 - (Math.min(v, scale) / scale) * (MEMORY_H - 4);
  let d = '';
  const gaps: { x: number; w: number; from: string; to: string }[] = [];
  day.forEach(([t, q], i) => {
    const prev = i ? day[i - 1] : null;
    const gap = prev && t - prev[0] > MEMORY_GAP_MS;
    if (gap) gaps.push({ x: Number(x(prev[0]).toFixed(2)), w: Number((x(t) - x(prev[0])).toFixed(2)), from: prev[1].at, to: q.at });
    d += `${!prev || gap ? 'M' : 'L'}${x(t).toFixed(2)},${y(q.working_set).toFixed(2)} `;
  });
  const lastGap = gaps[gaps.length - 1];
  const tail = full ? { tone: 'amber', text: `at the ceiling (${memoryGb(c * max)} GB): new work waits for room` }
    : lastGap ? { tone: 'dim', text: `restarted ${memoryAgo(now - Date.parse(lastGap.to))} ago` } : null;
  const kinds = memoryKinds(r);
  return {
    line, label, tail,
    bar: max ? { share: Math.min(1, Math.max(0, ws / max)), ceiling: c, full } : null,
    spark: { d: d.trim(), ceilY: c !== null ? Number(y(c * max).toFixed(2)) : null, gaps, full },
    kinds,
    projects: kinds ? memoryProjects(r) : null,
  };
}
// the day with the fresh readings in it: one per instant, oldest first, nothing older than 24 hours
export function memoryMerge(day: Loose, fresh: Loose, now: number): Loose[] {
  return memoryTimed([...(Array.isArray(day) ? day : []), ...(Array.isArray(fresh) ? fresh : [])]).filter(([t]) => t >= now - MEMORY_DAY_MS).map(([, r]) => r);
}
// what to ask the hub now, or null: the day, then only what's newer, at most once a minute, never
// while a request is out (the 10 s redraw asks nothing; a second's slack keeps a 60 s timer that
// fires a few ms early from skipping a minute)
export function memoryPlan(state: Loose, now: number): string | null {
  if (state.inFlight) return null;
  const due = !state.askedAt || now - state.askedAt >= MEMORY_ASK_MS - 1000;
  if (!due) return null;
  const day = memoryTimed(state.day);
  return day.length ? `memory.json?after=${encodeURIComponent(day[day.length - 1][1].at)}` : 'memory.json?since=24h';
}
// the state after an answer: a 200 with readings merges them; a 400 to an after (the hub refuses one
// over 6 hours old) drops the day so the next tick asks for it again at once; anything else (a hub
// restarting, a gateway's 401, an older hub's 404, a body that isn't readings) keeps the day it had
export function memoryAnswer(state: Loose, url: string, status: number, body: Loose, now: number) {
  const next = { ...state, inFlight: false };
  if (status === 200 && memoryMap(body) && Array.isArray(body.readings)) next.day = memoryMerge(state.day, body.readings, now);
  else if (status === 400 && /[?&]after=/.test(url)) { next.day = []; next.askedAt = 0; }
  return next;
}
