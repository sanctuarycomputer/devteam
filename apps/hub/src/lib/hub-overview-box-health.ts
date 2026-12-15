// kit-1767: the box strip's rules (kit-847, #1293's maximum workers, #1297's reclaim), moved from
// hub.html's box-memory block statement for statement, with their comments. The only changes are `export `, the
// types, and memoryMap below. Pure: no import, no DOM, nothing run at load but its values; compiled to
// lib-dist/lib/hub-overview-box-health.js. The page's part is views/hub-overview/box-health.ts.

// The page's script is untyped JavaScript; an answer off /box-health.json or an element is any.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// The block calls Object.hasOwn (ES2022), which every browser the hub supports has; the lib's ES2020 types
// lack it, so it is declared here, as a type only.
declare global {
  interface ObjectConstructor { hasOwn(o: object, k: PropertyKey): boolean; }
}

// a tile of the strip, and what its panel and line read
export type BhTile = { k: string; name: string; value: string; unit: string; sub: string; amber: string; spark?: string };

// hub-overview-memory.ts's line, the same text: a lib module imports no other (ruling m-20261129-043157380);
// test/box-health-page.test.mjs compares them
const memoryMap = (v: Loose): boolean => v !== null && typeof v === 'object' && !Array.isArray(v);
// ----- the box strip (kit-847): the hub's /box-health.json (box-health@1) in the memory line's place ----
// The pure part reads only what it is given, so test/box-health-page.test.mjs runs it in vm over every
// answer of the contract's fake. GB here is bytes / 1e9, as machine health writes it; the memory line
// above keeps its 2^30. Every time is the answer's own (its at), so the words don't move with the clock.
export const BH_ASK_MS = 5000; // the strip asks every 5 s while the Overview is shown
export const BH_GONE_MS = 60000; // after a 404 (no route: an older hub or gateway), once a minute
export const BH_W = 240, BH_H = 26; // a tile's line over the hour
export const BH_POINTS_MS = 6 * 3600e3; // claude.points: the hub's six hours of account readings
// box-health@1's headroom.claude_why, in the contract's sentences (as machine health says them); no-cswap
// is left to the Claude section, and a word this page doesn't know reads BH_CLAUDE_WHY_OTHER
export const BH_CLAUDE_WHY: Record<string, string> = {
  measuring: 'The token forecast needs more readings.',
  'no-projection': 'There is no token forecast now.',
  'no-claude-use': "No Claude use was measured on this machine in the last hour.",
  'none-by-workers': "None of the last hour's measured Claude use is by a worker.",
  lasts: "Claude capacity doesn't limit it.",
};
export const BH_CLAUDE_WHY_OTHER = 'There is no Claude limit to state now.';
export const bhFin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const bhOne = (n: number): string => String(Number(n.toFixed(1)));
export const bhGb = (b: number): string => bhOne(b / 1e9);
export const bhPct = (n: number): string => `${Math.round(n)}%`;
export const bhPlural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const bhClock = (iso: Loose): string | null => { const t = Date.parse(iso); return Number.isFinite(t) ? `${new Date(t).toISOString().slice(11, 16)} UTC` : null; };
export function bhAgo(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 60) return bhPlural(min, 'minute');
  const h = Math.floor(min / 60);
  return h < 48 ? bhPlural(h, 'hour') : bhPlural(Math.floor(h / 24), 'day');
}
// a held list and an answer's newer one, one per instant (the newer wins), oldest first, from `from` on
export function bhMerge(held: Loose, fresh: Loose, from = -Infinity): Loose[] {
  const by = new Map<number, Loose>();
  for (const x of [...(Array.isArray(held) ? held : []), ...(Array.isArray(fresh) ? fresh : [])]) {
    const t = memoryMap(x) ? Date.parse(x.at) : NaN;
    if (Number.isFinite(t) && t >= from) by.set(t, x);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, x]) => x);
}
export const bhIsAnswer = (b: Loose): boolean => memoryMap(b) && b.v === 1 && memoryMap(b.now) && Array.isArray(b.samples);
// what to ask the hub now, or null: the whole answer first (or after a refused after=), then only the
// newer samples; never while a request is out; every 5 s, or once a minute after a 404 (a second's slack,
// as memoryPlan has)
export function boxHealthPlan(state: Loose, now: number): string | null {
  if (state.inFlight) return null;
  const gap = state.route === false ? BH_GONE_MS : BH_ASK_MS;
  if (state.askedAt && now - state.askedAt < gap - 1000) return null;
  const held = state.answer?.samples;
  if (state.whole || !Array.isArray(held) || !held.length) return `box-health.json${state.plain ? '' : '?reclaim=1'}`;
  return `box-health.json?${state.plain ? '' : 'reclaim=1&'}after=${encodeURIComponent(held[held.length - 1].at)}`;
}
// the state after an answer: a whole answer replaces what is held; an after= one replaces all but its
// samples and claude.points, which join the held ones (samples kept to the answer's window, points to six
// hours); a 404 is no
// route (the memory line); a 400 to an after= keeps the strip and asks whole at once; anything else keeps
// the strip, marked as of its time
export function boxHealthAnswer(state: Loose, url: string, status: number, body: Loose, now: number): Loose {
  const next = { ...state, inFlight: false };
  const after = /[?&]after=/.test(url);
  if (status === 200 && bhIsAnswer(body)) {
    let a = body;
    if (after && state.answer) {
      const at = Date.parse(body.at), win = bhFin(body.window_s) ? body.window_s * 1000 : 3600e3;
      a = { ...body, samples: bhMerge(state.answer.samples, body.samples, Number.isFinite(at) ? at - win : -Infinity) };
      if (memoryMap(body.claude) && Array.isArray(body.claude.points)) a.claude = { ...body.claude, points: bhMerge(state.answer.claude?.points, body.claude.points, Number.isFinite(at) ? at - BH_POINTS_MS : -Infinity) };
    }
    return { ...next, answer: a, failed: false, whole: false, route: true };
  }
  if (status === 404) return { ...next, answer: null, failed: false, whole: false, route: false };
  if (status === 400 && after) return { ...next, whole: true, askedAt: 0 };
  // a gateway older than reclaim=1 (box.reclaim) refuses it: asked without it from here on
  if (status === 400 && !next.plain) return { ...next, plain: true, whole: true, askedAt: 0 };
  return { ...next, failed: true };
}
// a tile's line: each sample's share of its limit across the hour before the answer's at
export function bhSpark(a: Loose, share: (s: Loose) => number | null): string {
  const end = Date.parse(a.at), win = bhFin(a.window_s) && a.window_s > 0 ? a.window_s * 1000 : 3600e3;
  if (!Number.isFinite(end)) return '';
  let d = '';
  for (const s of a.samples) {
    const t = memoryMap(s) ? Date.parse(s.at) : NaN, v = memoryMap(s) ? share(s) : null;
    if (!Number.isFinite(t) || !bhFin(v) || t < end - win || t > end) continue;
    const x = ((t - (end - win)) / win) * BH_W, y = BH_H - Math.min(1, Math.max(0, v)) * (BH_H - 2);
    d += `${d ? 'L' : 'M'}${Number(x.toFixed(1))},${Number(y.toFixed(1))} `;
  }
  return d.trim();
}
// the disk's last hour in words
export function bhTrend(d: Loose): string {
  const bph = d.bytes_per_hour;
  if (!bhFin(bph)) return 'measuring';
  if (Math.abs(bph) < 0.05e9) return 'steady over the last hour';
  if (bph > 0) return `growing ${bhGb(bph)} GB an hour`;
  const hours = bhFin(d.free) ? d.free / -bph : null;
  const full = hours === null ? '' : `, full in about ${hours < 48 ? bhPlural(Math.round(hours), 'hour') : bhPlural(Math.round(hours / 24), 'day')}`;
  return `shrinking ${bhGb(-bph)} GB an hour${full}`;
}
// the lead: room for workers, what limits it, and what isn't counted
export function bhLead(a: Loose) {
  const h = memoryMap(a.headroom) ? a.headroom : {}, c = memoryMap(a.now.cpu) ? a.now.cpu : {};
  if (!bhFin(h.room)) return { big: null, amber: false, words: "Room for workers isn't measured on this machine." };
  const n = (k: string): number | null => (bhFin(h[k]) ? h[k] : null);
  const m = n('memory'), cp = n('cpu'), cl = n('claude'), ready = n('ready'), starts = n('starts');
  const join = (xs: Loose[], sep: string): string => xs.filter(Boolean).join(sep);
  const fit = join([m !== null && `${m} fit by memory`, cp !== null && `${cp} by CPU`], ', ');
  const words: string[] = [];
  if (h.binds === 'memory') {
    const why = join([fit, cl !== null && `${cl} by Claude capacity`, ready !== null && (ready === 1 ? '1 ticket is ready' : `${ready} tickets are ready`)], '; ');
    words.push(why ? `Memory limits it: ${why}.` : 'Memory limits it.');
  } else if (h.binds === 'cpu') {
    const use = bhFin(c.used) && bhFin(c.limit) ? `${bhOne(c.used)} of ${bhOne(c.limit)} cores in use` : null;
    const wait = bhFin(c.some60) ? `tasks waited for CPU ${bhPct(c.some60)} of the last minute` : null;
    words.push(use || wait ? `CPU limits it: ${join([use, wait], ', ')}.` : 'CPU limits it.');
    if (m !== null) words.push(`Memory has room for ${m}.`);
  } else if (h.binds === 'claude') {
    const p = memoryMap(a.claude) && memoryMap(a.claude.projection) ? a.claude.projection : null;
    const out = p ? Date.parse(p.runs_out_at) : NaN, at = Date.parse(a.at), reset = p ? Date.parse(p.next_reset_at) : NaN;
    if (!Number.isFinite(out) || !Number.isFinite(at)) words.push('Claude capacity limits it.');
    else if (out <= at) words.push('Claude capacity limits it: every account is used up now.');
    else words.push(`Claude capacity limits it: at this rate every account is used up about ${bhPlural(Math.round((out - at) / 3600e3), 'hour')} from now${Number.isFinite(reset) && out < reset ? ', before the next reset' : ''}.`);
    const by = join([m !== null && `By memory ${m} fit`, cp !== null && `by CPU ${cp}`], ', ');
    if (by) words.push(`${by.charAt(0).toUpperCase()}${by.slice(1)}.`);
  } else if (h.binds === 'ready') {
    const rest = join([m !== null && `memory has room for ${m}`, cp !== null && `CPU for ${cp}`], ', ');
    words.push(`Ready tickets limit it${starts !== null ? `: ${starts} can start now` : ''}${rest ? `; ${rest}` : ''}.`);
  } else if (fit) words.push(`${fit}.`);
  const unknown = Array.isArray(h.ready_unknown) ? h.ready_unknown.filter((x: unknown) => typeof x === 'string') : [];
  if (unknown.length === 1) words.push(`${unknown[0]} isn't counted: its count isn't known.`);
  else if (unknown.length) words.push(`${unknown.join(', ')} aren't counted: their counts aren't known.`);
  if (typeof h.claude_why === 'string' && h.claude_why !== 'no-cswap') words.push(Object.hasOwn(BH_CLAUDE_WHY, h.claude_why) ? BH_CLAUDE_WHY[h.claude_why] : BH_CLAUDE_WHY_OTHER);
  return { big: h.room === 0 ? 'Full: no room for more workers' : `Room for ${bhPlural(h.room, 'more worker', 'more workers')}`, amber: h.room === 0, words: words.join(' ') };
}
// the most workers in all (headroom.max_workers), or null without it: the figure, the limit that binds
// with the others beside it, and the answer's own words to raise it (words only: nothing here acts).
// A limit not measured is named as such, never shown as 0.
export const BH_LIMITS: Record<string, string> = { cpu: 'CPU', memory: 'Memory', claude: 'Claude capacity', disk: 'Disk' };
export function bhMax(a: Loose) {
  const x = memoryMap(a.headroom) && memoryMap(a.headroom.max_workers) ? a.headroom.max_workers : null;
  if (!x || !bhFin(x.now)) return null;
  const fig = (k: string): string => (k === 'disk' ? `${BH_LIMITS.disk} about ${x.disk}${x.disk_estimate === true ? ' (estimate)' : ''}` : k === 'claude' ? `${BH_LIMITS.claude} ${x.claude}${x.claude_now === true ? ' until a reset' : ' sustained'}` : `${BH_LIMITS[k]} ${x[k]}`);
  const keys = Object.keys(BH_LIMITS);
  const atLeast = x.most_at_least === true && bhFin(x.claude_at_least);
  const others = keys.filter((k) => k !== x.binds && bhFin(x[k])).map(fig);
  if (!atLeast && !bhFin(x.claude) && bhFin(x.claude_at_least)) others.push(`${BH_LIMITS.claude} lasts past ${x.claude_at_least}`);
  const unknown = keys.filter((k) => !bhFin(x[k]) && !(k === 'claude' && bhFin(x.claude_at_least))).map((k) => BH_LIMITS[k]);
  // in the first minutes after a restart CPU and memory aren't measured yet: the figure is partial and can drop
  const partial = !bhFin(x.cpu) || !bhFin(x.memory);
  const words: string[] = [];
  const known = bhFin(x.most) && Object.hasOwn(BH_LIMITS, x.binds);
  if (known && atLeast) words.push(`Bottleneck unknown past ${bhPlural(x.most, 'worker')}: ${BH_LIMITS.claude} lasts past the forecast's reach there.`);
  else if (known) words.push(`Bottleneck: ${BH_LIMITS[x.binds]} — about ${bhPlural(x.most, 'worker')}${x.binds === 'claude' ? (x.claude_now === true ? ' until an account resets' : ' sustained') : ''}.`);
  if (others.length) words.push(`${known ? 'Others' : 'Limits'}: ${others.join(', ')}.`);
  if (unknown.length) words.push(`${partial && known ? 'Partial: ' : ''}${unknown.join(', ')} ${unknown.length === 1 ? "isn't" : "aren't"} measured${partial ? ' yet' : ''}.`);
  words.push(`${bhPlural(x.now, 'worker holds', 'workers hold')} a slot now.`);
  const suggest = known && Array.isArray(x.suggest) ? x.suggest.filter((t: unknown) => typeof t === 'string' && t) : [];
  const big = !known ? "Maximum workers isn't measured yet" : `Maximum workers: ${atLeast ? 'at least' : 'about'} ${x.most}${partial ? ' so far' : ''}`;
  return { big, words: words.join(' '), suggest };
}
// the worker pool over the answer's hour (samples' workers, max and next): three lines on one scale, a
// sample with no value or a missing stretch of samples breaking its line (a gap, never a 0); null when
// no sample has workers or max. binds is the max's limit now, from headroom.max_workers.
export const BH_WK_H = 60, BH_WK_GAP_MS = 15000;
export function bhWorkersView(a: Loose) {
  const end = Date.parse(a.at), win = bhFin(a.window_s) && a.window_s > 0 ? a.window_s * 1000 : 3600e3;
  if (!Number.isFinite(end) || !Array.isArray(a.samples)) return null;
  const pts: { t: number; s: Loose }[] = a.samples.map((s: Loose) => (memoryMap(s) ? { t: Date.parse(s.at), s } : null)).filter((p: Loose) => p && Number.isFinite(p.t) && p.t >= end - win && p.t <= end);
  const vals = (k: string): number[] => pts.map((p) => p.s[k]).filter(bhFin);
  if (!vals('workers').length && !vals('max').length) return null;
  const top = Math.max(1, ...vals('workers'), ...vals('max')) * 1.15;
  const line = (k: string): string => {
    let d = '', prev: number | null = null;
    for (const p of pts) {
      const v = p.s[k];
      if (!bhFin(v)) { prev = null; continue; }
      const x = ((p.t - (end - win)) / win) * BH_W, y = BH_WK_H - (Math.min(v, top) / top) * (BH_WK_H - 2);
      d += `${prev === null || p.t - prev > BH_WK_GAP_MS ? 'M' : 'L'}${Number(x.toFixed(1))},${Number(y.toFixed(1))} `;
      prev = p.t;
    }
    return d.trim();
  };
  const x = memoryMap(a.headroom) && memoryMap(a.headroom.max_workers) ? a.headroom.max_workers : {};
  const binds = Object.hasOwn(BH_LIMITS, x.binds) ? BH_LIMITS[x.binds] : null;
  const last = (k: string): number | null => { const v = vals(k); return v.length ? v[v.length - 1] : null; };
  const w = last('workers'), m = last('max'), n = last('next');
  return {
    actual: line('workers'), max: line('max'), next: line('next'), top: Math.round(top), binds,
    legend: [w !== null && ['wk-act', `Holding a slot ${w}`], m !== null && ['wk-max', `Maximum ${m}${binds ? `, held by ${binds}` : ''}`], n !== null && ['wk-next', `Next limit ${n}`]].filter(Boolean) as [string, string][],
    label: `Workers over the last hour: ${[w !== null ? `${w} holding a slot now` : 'workers not read', m !== null ? `a maximum of ${m}${binds ? ` held by ${binds}` : ''}` : 'the maximum not measured'].join(', ')}.`,
  };
}
// what the strip says, or null with no answer: the lead, the four tiles, their panels and the foot
export function boxHealthView(a: Loose, failed: boolean) {
  if (!memoryMap(a) || !memoryMap(a.now)) return null;
  const at = Date.parse(a.at);
  if (!Array.isArray(a.samples)) a = { ...a, samples: [] };
  const lead = { ...bhLead(a), asOf: failed ? (bhClock(a.at) ? `as of ${bhClock(a.at)}` : null) : null };
  const c = memoryMap(a.now.cpu) ? a.now.cpu : {}, mem = memoryMap(a.now.memory) ? a.now.memory : {};
  const disks = Array.isArray(a.now.disks) ? a.now.disks.filter(memoryMap) : [];
  const io = memoryMap(a.now.io) ? a.now.io : null;
  const row = (k: string, v: string | null | undefined): [string, string] | null => (v === null || v === undefined ? null : [k, v]);
  const rows = (...l: ([string, string] | null)[]) => l.filter(Boolean) as [string, string][];
  // CPU
  const cpuTile: BhTile = {
    k: 'cpu', name: 'CPU', value: bhFin(c.used) ? bhOne(c.used) : '—', unit: bhFin(c.limit) ? `of ${bhOne(c.limit)} cores` : 'cores',
    sub: bhFin(c.some60) ? `waiting for CPU ${bhPct(c.some60)} of the last minute` : Array.isArray(c.load) && bhFin(c.load[0]) ? `load ${bhOne(c.load[0])}` : '',
    amber: bhFin(c.some60) && c.some60 >= 40 ? 'full' : '',
  };
  cpuTile.spark = bhFin(c.limit) && c.limit > 0 ? bhSpark(a, (s) => (bhFin(s.cpu) ? s.cpu / c.limit : null)) : '';
  const cores = Array.isArray(c.host_cores) ? c.host_cores.filter(bhFin).map((x: number) => Math.round(Math.min(1, Math.max(0, x)) * 100)) : [];
  const loads = Array.isArray(c.load) && c.load.length && c.load.every(bhFin) ? c.load.map(bhOne).join(' ') : null;
  const cpuPanel = {
    title: c.shared === true ? `Each of the host's ${cores.length} cores` : 'Each core',
    note: c.shared === true && bhFin(c.limit) ? `The box may use ${bhOne(c.limit)} of these; other machines share the rest, so the bars are the host's.` : null,
    cores, caption: 'CPU now',
    rows: rows(
      row('In use', bhFin(c.used) ? (bhFin(c.limit) ? `${bhOne(c.used)} of ${bhOne(c.limit)} cores` : `${bhOne(c.used)} cores`) : null),
      row(c.load_scope === 'host' ? 'Host load over 1, 5 and 15 minutes' : 'Load over 1, 5 and 15 minutes', loads),
      row('Tasks waiting for CPU, last minute', bhFin(c.some60) ? bhPct(c.some60) : null),
      row(bhFin(c.limit) ? `Held at the ${bhOne(c.limit)}-core limit, last minute` : 'Held at the core limit, last minute', bhFin(c.throttled) ? bhPct(c.throttled * 100) : null),
    ),
  };
  // memory
  const ceil = bhFin(mem.ceiling) && bhFin(mem.max) ? mem.ceiling * mem.max : null;
  const full = ceil !== null && bhFin(mem.used) && mem.used >= ceil;
  const memTile: BhTile = {
    k: 'mem', name: 'Memory', value: bhFin(mem.used) ? bhGb(mem.used) : '—', unit: bhFin(mem.max) ? `of ${bhGb(mem.max)} GB` : 'GB',
    sub: full ? 'new work waits for room' : ceil !== null && bhFin(mem.used) ? `${bhGb(ceil - mem.used)} GB below the ceiling` : bhFin(mem.available) ? `${bhGb(mem.available)} GB available` : '',
    amber: full ? 'at the ceiling' : '',
  };
  memTile.spark = bhFin(mem.max) && mem.max > 0 ? bhSpark(a, (s) => (bhFin(s.mem) ? s.mem / mem.max : null)) : '';
  const memPanel = {
    title: 'Last 24 hours', caption: 'Memory now',
    rows: rows(
      row('In use', bhFin(mem.used) ? (bhFin(mem.max) ? `${bhGb(mem.used)} of ${bhGb(mem.max)} GB` : `${bhGb(mem.used)} GB`) : null),
      row('Available', bhFin(mem.available) ? `${bhGb(mem.available)} GB` : null),
      row('New work waits at (the ceiling)', ceil !== null ? `${bhGb(ceil)} GB` : null),
      row('Swap', mem.swap_max === 0 ? 'none on this box' : bhFin(mem.swap_used) && bhFin(mem.swap_max) ? `${bhGb(mem.swap_used)} of ${bhGb(mem.swap_max)} GB` : null),
      row('Tasks waiting for memory, last minute', bhFin(mem.some60) ? bhPct(mem.some60) : null),
    ),
  };
  // disk: the first volume on the tile, every volume in the panel
  const d0 = disks[0] ?? null;
  const diskTile: BhTile = {
    k: 'disk', name: 'Disk', value: d0 && bhFin(d0.free) ? bhGb(d0.free) : '—', unit: d0 && bhFin(d0.total) ? `GB free of ${bhGb(d0.total)}` : 'GB free',
    sub: d0 ? bhTrend(d0) : '', amber: '',
  };
  // what the machine's last prune could free (box.reclaim, machine prune), beside the disk figure
  const rc = memoryMap(a.box) && memoryMap(a.box.reclaim) && bhFin(a.box.reclaim.bytes) && bhFin(a.box.reclaim.processes) ? a.box.reclaim : null;
  const reclaimWords = rc ? `reclaimable: ${bhGb(rc.bytes)} GB, ${rc.processes} ${rc.processes === 1 ? 'process' : 'processes'}` : '';
  if (reclaimWords) diskTile.sub = [diskTile.sub, reclaimWords].filter(Boolean).join(' · ');
  diskTile.spark = d0 && bhFin(d0.total) && d0.total > 0 ? bhSpark(a, (s) => (bhFin(s.disk) ? (d0.total - s.disk) / d0.total : null)) : '';
  const diskPanel = {
    tables: disks.map((d: Loose, i: number) => ({
      caption: disks.length === 1 ? 'Where worktrees live' : `Volume ${i + 1}`,
      rows: rows(
        row('Free', bhFin(d.free) ? (bhFin(d.total) ? `${bhGb(d.free)} of ${bhGb(d.total)} GB` : `${bhGb(d.free)} GB`) : null),
        row('Inodes free', bhFin(d.inodes_free) && bhFin(d.inodes) ? `${bhOne(d.inodes_free / 1e6)} of ${bhOne(d.inodes / 1e6)} million` : null),
        row('Over the last hour', bhTrend(d)),
        ...(i === 0 && reclaimWords ? [row('Reclaimable (machine prune)', `${bhGb(rc.bytes)} GB, ${rc.processes} ${rc.processes === 1 ? 'process' : 'processes'}`)] : []),
      ),
    })),
  };
  // disk waits
  const ioTile: BhTile = io && bhFin(io.some60)
    ? { k: 'io', name: 'Disk waits', value: String(Math.round(io.some60)), unit: '% of the last minute', sub: bhFin(io.full60) ? `every task waiting ${bhPct(io.full60)}` : '', amber: '' }
    : { k: 'io', name: 'Disk waits', value: '—', unit: 'not read here', sub: '', amber: '' };
  ioTile.spark = bhSpark(a, (s) => (bhFin(s.io) ? s.io / 100 : null));
  const ioPanel = io
    ? { caption: 'Disk waits', rows: rows(row('Some tasks waiting, last 10 s', bhFin(io.some10) ? bhPct(io.some10) : null), row('Some tasks waiting, last minute', bhFin(io.some60) ? bhPct(io.some60) : null), row('Every task waiting, last minute', bhFin(io.full60) ? bhPct(io.full60) : null)), line: null }
    : { caption: 'Disk waits', rows: [], line: "Disk waits aren't read on this machine." };
  // the foot: the box's own state
  const b = memoryMap(a.box) ? a.box : {}, onBox = bhFin(b.oom_kills);
  const started = typeof b.started_at === 'string' ? Date.parse(b.started_at) : NaN;
  const g = memoryMap(b.github) && bhFin(b.github.left) && bhFin(b.github.limit) ? b.github : null;
  const num = (x: number): string => x.toLocaleString('en-US');
  const foot = [
    Number.isFinite(started) && Number.isFinite(at) && (onBox ? `Restarted ${bhAgo(at - started)} ago` : `Up ${bhAgo(at - started)}`),
    onBox && `Out-of-memory kills since ${b.oom_kills}`,
    g && `GitHub ${num(g.left)} of ${num(g.limit)} left${bhClock(g.resets_at) ? `, resets ${bhClock(g.resets_at)}` : ''}`,
    typeof b.kit === 'string' && `${onBox ? 'Box kit' : 'Kit'} ${b.kit}${typeof b.latest === 'string' ? (b.latest === b.kit ? ', the latest' : `, ${b.latest} is out`) : ''}`,
  ].filter(Boolean) as string[];
  return { lead, tiles: [cpuTile, memTile, diskTile, ioTile], panels: { cpu: cpuPanel, mem: memPanel, disk: diskPanel, io: ioPanel }, foot };
}
