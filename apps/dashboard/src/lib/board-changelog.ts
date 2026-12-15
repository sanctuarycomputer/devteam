// kit-1770: the Changelog's pure rules, the progress-changelog block of index.html (#1074, with #1084's line in clRows), as
// index.html has it, with types and exports. No imports and no DOM at import: compiled to
// lib-dist/lib/board-changelog.js, which the tree's progress-changelog.data.test.mjs imports.
// `Loose` is `any`: a ticket, a merge or a release as /api/data serves it.
type Loose = any;

/* progress-changelog start */
// A merge this recent is fresh (tinted, with a blue dot); ages tick each second.
export const CL_FRESH = 10 * 60000;
// How long ago, in words.
export function clAgo(ms: number, now: number = Date.now()): string {
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
// The rows, newest first: every merged ticket of tickets (its PR and release from progress; not one closed done
// elsewhere, whose work is another row's), and with maint the
// merges with no ticket (progress.changelog.chores), each with its kind (a squash's id is its title, not a branch).
export function clRows(p: Loose, { tickets = p.tickets, maint = false }: Loose = {}): Loose[] {
  const rows: Loose[] = tickets.filter((t: Loose) => t.merged_at && !t.done_elsewhere && !Number.isNaN(Date.parse(t.merged_at))).map((t: Loose) => ({ kind: 'ticket', key: `t:${t.id}`, id: t.id, title: t.title, pr: t.pr ?? null, repo: t.repo || 'home', ms: Date.parse(t.merged_at), rel: t.released_in || null }));
  if (maint) for (const c of p.changelog?.chores || []) rows.push({ kind: 'chore', key: `c:${c.repo}:${c.pr}:${c.id}`, id: c.id, ckind: c.kind, squash: !!c.squash, pr: c.pr ?? null, repo: c.repo || 'home', ms: Date.parse(c.merged_at), rel: c.released_in || null });
  return rows.sort((a, b) => b.ms - a.ms || a.key.localeCompare(b.key));
}
// Unreleased (no release) and each release's rows, newest release first: the data's releases (each with when it was
// tagged), then any a row names that they don't (an older one), by its newest row. A release with no row is left out.
// listed: whether its maintenance merges are in the data (the data sends them for its last releases only: an older
// one is marked maint: false, and one it doesn't list has none).
export function clGroups(rows: Loose[], releases: Loose[] = []): { unreleased: Loose[]; releases: Loose[] } {
  const unreleased = rows.filter((r) => !r.rel);
  const by = new Map<string, Loose[]>();
  for (const r of rows) if (r.rel) { const k = `${r.repo}\0${r.rel}`; if (!by.has(k)) by.set(k, []); by.get(k)!.push(r); }
  const known = releases.filter((x) => by.has(`${x.repo}\0${x.tag}`)).map((x) => ({ repo: x.repo, tag: x.tag, at: Date.parse(x.at), listed: x.maint !== false, rows: by.get(`${x.repo}\0${x.tag}`) }));
  const seen = new Set(releases.map((x) => `${x.repo}\0${x.tag}`));
  const other = [...by].filter(([k]) => !seen.has(k)).map(([k, rs]) => ({ repo: rs[0].repo, tag: k.slice(k.indexOf('\0') + 1), at: null, listed: false, rows: rs })).sort((a, b) => b.rows[0].ms - a.rows[0].ms);
  return { unreleased, releases: [...known.sort((a, b) => b.at - a.at), ...other] };
}
// What Show maintenance can't show: under a goal, none (a merge with no ticket is in no goal); else each repo whose
// chores no commit names (chores_by: rebase, or a forge with no PRs); and each repo with no release tag that has
// maintenance merges, whose merges are in Unreleased for good (it makes no releases), so the count above says so.
export function clMaintNote(p: Loose, { maint = false, goal = false }: { maint?: boolean; goal?: boolean } = {}): string {
  if (!maint) return '';
  if (goal) return 'Maintenance is hidden while a goal is picked: a merge with no ticket belongs to no goal.';
  const why: Record<string, string> = { rebase: 'rebase-merges, so its commits name no PR', none: 'lands work without pull requests' };
  const by = Object.entries(p.changelog?.chores_by || {}).filter(([, b]: Loose) => why[b]);
  const has = new Set((p.changelog?.chores || []).map((c: Loose) => c.repo || 'home'));
  const untagged = (p.changelog?.untagged || []).filter((r: Loose) => has.has(r));
  return [
    ...by.map(([repo, b]: Loose) => `Maintenance merges can't be listed${repo === 'home' ? '' : ` for ${repo}`}: ${repo === 'home' ? 'this project' : 'it'} ${why[b]}.`),
    ...untagged.map((repo: Loose) => `${repo === 'home' ? 'This project' : repo} has no release tags on its main branch, so its maintenance merges stay in Unreleased.`),
  ].join(' ');
}
/* progress-changelog end */
