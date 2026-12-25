// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;

// kit-998: the job helpers of index.html's goal-peek block that import nothing (REC_RESULT, recWord, REC_DAYS, REC_UNIT,
// recOrd, recEvery, recKind, recTook), so Node can import them from lib-dist/ (spec, The lib). This module imports
// nothing at all (apps-src@1: a src/lib module that imports code fails Turbopack or Node).

export const REC_RESULT = { pass: ['passed', 'good'], fail: ['failed', 'high'], error: ['error', 'high'], started: ['started', ''], nothing: ['nothing to do', ''], abandoned: ['abandoned', 'medium'], done: ['done', 'good'] };
// Object.hasOwn is ES2022; the app's ES2020 lib types it through the global declaration in src/lib/threads-core-rules.ts.
export const recWord = (table: Loose, k: Loose) => (Object.hasOwn(table, String(k)) ? table[k] : null);
export const REC_DAYS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
export const REC_UNIT = { h: ['hour', 'hours'], d: ['day', 'days'], w: ['week', 'weeks'], mo: ['month', 'months'] };
export const recOrd = (n: Loose) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
// how often, in words: "every 6 hours", "every day at 02:00 UTC", "every week on Monday", "every month on the 19th";
// short leaves out "every" (a table's cell); anything else (a built-in's "each cycle") as it is
export const recEvery = (e: Loose, short: Loose = false) => {
  const m = /^(\d+)(h|d|w|mo)$/.exec(String(e?.every ?? ''));
  if (!m) return String(e?.every ?? '');
  const n = Number(m[1]), [one, many] = (REC_UNIT as Loose)[m[2]];
  let t = n === 1 ? one : `${n} ${many}`;
  if (e.on != null && e.on !== '') t += m[2] === 'w' ? ` on ${(REC_DAYS as Loose)[e.on] ?? e.on}` : ` on the ${recOrd(Number(e.on))}`;
  if (e.at) t += ` at ${e.at} UTC`;
  return short ? t : `every ${t}`;
};
export const recKind = (e: Loose) => (e?.kind === 'check' ? 'check' : e?.kind === 'chore' ? (e.by === 'worker' ? 'chore, by a worker' : e.by === 'supervisor' ? 'chore, by the supervisor' : 'chore') : String(e?.kind ?? ''));
export const recTook = (sec: Loose) => (sec == null || !Number.isFinite(Number(sec)) ? '' : Number(sec) < 90 ? `${Math.round(Number(sec) * 10) / 10} s` : `${Math.round(Number(sec) / 60)} min`);
