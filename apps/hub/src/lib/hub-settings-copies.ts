// kit-1010 ruling 1: exact copies of the helpers Settings calls in views not ported yet (hub.html 1161,
// 1165-1171, 2581-2582), the fallbacks views/hub-settings/others.ts gives ported(). Once kit-1009 and the
// threads port land, a later ticket imports theirs instead. Compiled to lib-dist/lib/hub-settings-copies.js
// and unit-tested on Node against the old page's own lines.

export const elCopy = (tag: string, cls?: string | null, text?: unknown): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = String(text); return e; };
export const pluralCopy = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export function agoTextCopy(iso: unknown): string {
  const t = Date.parse((iso as string) ?? '');
  if (!(t > 0)) return 'never';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
// eslint-disable-next-line no-control-regex -- the old page's set of unsafe characters, as it is
export const T_UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
export const tLineCopy = (s: unknown, n: number): string => { const x = String(s ?? '').replace(T_UNSAFE, ' ').replace(/\s+/g, ' ').trim(); const c = x.slice(0, n); return /[\ud800-\udbff]$/.test(c) ? c.slice(0, -1) : c; };
