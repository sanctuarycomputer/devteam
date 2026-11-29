// kit-1009: the Overview's rules, moved from hub.html statement for statement, with their comments: plural,
// agoText, relNums and relCmp (H:1165-1174 at 38e0ef29), and the hub-overview block (H:1649-1684). Their only
// changes are `export ` and the types. Pure: no import, no DOM, nothing run at load but its values; compiled
// to lib-dist/lib/hub-overview-rules.js.

// The page's script is untyped JavaScript; a value read off a hello is any.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// heldPill's tLine: a copy of hub-overview-alerts.ts's two lines, kept the same text (ruling m-20261129-043157380; hub-overview.test.mjs compares them)
const T_UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
const tLine = (s: unknown, n: number): string => { const x = String(s ?? '').replace(T_UNSAFE, ' ').replace(/\s+/g, ' ').trim(); const c = x.slice(0, n); return /[\ud800-\udbff]$/.test(c) ? c.slice(0, -1) : c; };

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export function agoText(iso: Loose): string {
  const t = Date.parse(iso ?? '');
  if (!(t > 0)) return 'never';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
// kit releases compared by their numbers; "+local" is the same release with local changes
export const relNums = (k: Loose): number[] | null => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(k ?? '')); return m ? m.slice(1).map(Number) : null; };
export const relCmp = (a: number[], b: number[]): number => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

// The Overview's rules (kit-94), pure: what a project's tab and Inbox stat count, the partly-held
// pill, the machine switch's mode, and the address keys no view loses. They read only what they are
// given (and tLine), so test/hub-overview.test.mjs runs them in vm.
export const wholeN = (v: Loose): number => (Number.isInteger(v) && v >= 0 ? v : 0);
// red questions, then the threads in their most pressing state's colour: ready to accept (with the
// owner's moves) green, else the owner's moves blue, else those waiting on the supervisor grey
export function tabCounts(inbox: Loose, threads: Loose) {
  const q = Number.isInteger(inbox) && inbox > 0 ? inbox : 0;
  const t = threads && typeof threads === 'object' ? threads : {};
  const you = wholeN(t.you), waiting = wholeN(t.waiting), ready = wholeN(t.ready);
  const th = ready ? { n: ready + you, tone: 'ok', title: `${ready} ready to accept${you ? `, ${you} your move` : ''}` }
    : you ? { n: you, tone: 'you', title: `${you} your move` }
    : waiting ? { n: waiting, tone: 'wait', title: 'all waiting on the supervisor' } : null;
  return { q, th };
}
// a fleet whose goals are mixed (at least two of run, drain, park): "Partly parked · 2 of 11 goals
// running"; its hover names the held goals when the hello does (fleet.goals.held), else the counts
export function heldPill(fleet: Loose) {
  const g = fleet && typeof fleet === 'object' ? fleet.goals : null;
  if (!g || typeof g !== 'object') return null;
  const { run, drain, park } = g;
  if (![run, drain, park].every((n) => Number.isInteger(n) && n >= 0)) return null;
  const total = run + drain + park;
  if (!total || [run, drain, park].filter(Boolean).length < 2) return null;
  const word = park ? 'Partly parked' : 'Partly draining';
  const named = Array.isArray(g.held) ? g.held.filter((h: Loose) => h && typeof h === 'object' && typeof h.title === 'string').slice(0, 20).map((h: Loose) => `${tLine(h.title, 200)}: ${tLine(typeof h.why === 'string' && h.why ? h.why : typeof h.mode === 'string' && h.mode ? h.mode : 'held', 200)}`) : [];
  return { word, running: run, total, text: `${word} · ${run} of ${total} goals running`, title: named.length ? named.join('\n') : `${park} parked, ${drain} draining` };
}
// the machine switch: the mode every steerable project shares, or mixed; and the three tallies
export function machineMode(modes: Loose[]) {
  const counts: Record<string, number> = { running: 0, draining: 0, parked: 0 };
  const ms = modes.filter((m) => ['run', 'drain', 'park'].includes(m));
  for (const m of ms) counts[({ run: 'running', drain: 'draining', park: 'parked' } as Record<string, string>)[m]]++;
  const mode = !ms.length ? null : ms.every((m) => m === ms[0]) ? ms[0] : 'mixed';
  return { mode, counts };
}
// a project's address: its name, with 6 hex of its root when two share it or the name is a view's
export const HUB_VIEWS = ['overview', 'terminal', 'settings'];
export const hubKey = (name: Loose, twins: Loose, hex: Loose): string => (twins || HUB_VIEWS.includes(String(name)) ? `${name}-${hex}` : String(name));
