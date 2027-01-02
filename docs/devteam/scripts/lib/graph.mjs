/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { FULL_SHA } from './base.mjs';
import { HOME_CWD } from './base.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { ancestorOf } from './base.mjs';
import { committedComponents } from './repos.mjs';
import { componentsOn } from './links.mjs';
import { covered } from './observe.mjs';
import { devteamLine } from './links.mjs';
import { factGet } from './base.mjs';
import { factSet } from './base.mjs';
import { factsRepo } from './repos.mjs';
import { fullShaOf } from './base.mjs';
import { gitBatch } from './base.mjs';
import { gitCommonDirOf } from './base.mjs';
import { gitStatus } from './base.mjs';
import { goalMode } from './holds.mjs';
import { heldSessionEnded } from './panes.mjs';
import { isObj } from './canvas-command.mjs';
import { isoOf } from './next-moves.mjs';
import { lastPhaseOf } from './fleet.mjs';
import { linesDeclared } from './links.mjs';
import { loadSettings } from './settings.mjs';
import { logObjects } from './log-sync.mjs';
import { mainRoot } from './state.mjs';
import { mergeShaFor } from './repos.mjs';
import { mergedAt } from './repos.mjs';
import { out } from './base.mjs';
import { phaseRunStart } from './next-moves.mjs';
import { projectRel } from './state.mjs';
import { readJson } from './base.mjs';
import { readLog } from './log-sync.mjs';
import { repo } from './repos.mjs';
import { repoOfTicketLink } from './repos.mjs';
import { repoReadable } from './repos.mjs';
import { resolvePane } from './sessions.mjs';
import { rest } from './state.mjs';
import { runDir } from './state.mjs';
import { sha256 } from './lens.mjs';
import { shallowOf } from './base.mjs';
import { slug } from './base.mjs';
import { spawnSync } from 'node:child_process';
import { spendByWho } from './spend.mjs';
import { ticketGoals } from './holds.mjs';
import { tmuxTarget } from './base.mjs';
import { writeJsonAtomic } from './probes.mjs';
/* imports end */
// Computed once per read of the log (a write starts a new read): callers don't change what they get.
export const memo = (key, fn) => { const l = readLog(); l.memo ??= new Map(); if (!l.memo.has(key)) l.memo.set(key, fn()); return l.memo.get(key); };
// A ticket names one component, or several in components (a chore, spike or fix across lines, planning.md
// §4). Here one with several has its first as component, the one its id starts with, so a reader that
// knows one component treats it by that one; componentsOf is all of them.
export const tickets = () => memo('tickets', () => new Map(logObjects('ticket').map((t) => [t.id, t.components ? { ...t, component: t.components[0] } : t])));
export const componentsOf = (t) => t?.components ?? [t?.component];
export const features = () => memo('features', () => new Map(logObjects('feature').map((f) => [f.id, f])));
export const isActive = (t) => !t.superseded_by;
// A held ticket is one the supervisor chose not to schedule yet (`ticket hold <id> --reason "why" --for <cause>…`; `ticket release <id>` lifts it).
export const isHeld = (t) => typeof t.held === 'string' && t.held.trim() !== '';
export const activeTickets = () => new Map([...tickets()].filter(([, t]) => isActive(t)));
// A ticket whose work landed elsewhere (another ticket's PR, an operator's PR): the supervisor closed
// it with `ticket done-elsewhere`, naming the commit on main that did it. Its record, else null.
export const doneElsewhereOf = (t) => (t && typeof t.done_elsewhere === 'object' && t.done_elsewhere !== null && typeof t.done_elsewhere.commit === 'string' ? t.done_elsewhere : null);
// The commit a ticket was closed done elsewhere at, while it is still on its repo's main and no revert
// there stands against it (revertedBy): re-read as a merge is, so a main rewritten past it, or a revert
// since, opens the ticket again (a repo this machine can't read reads as not landed, as its merges do).
export const doneElsewhereOnMain = (de, R) => { const D = de?.repo === 'home' ? repo('home') : R; const main = D?.mainRef(); return !!de && !!main && ancestorOf(de.commit, main, D.root) === true && !revertedBy(de.commit, main, D.root); };
// The commit on main that reverts this one and stands (no revert of it stands in its turn), else null.
// A revert is a commit whose message says "This reverts commit <sha>" (git revert's words) at the start
// of a line, naming it, or naming a merge that brought it (the merge holds it, the merge's first parent
// doesn't); a merge's revert counts only when it kept that first parent (git revert -m 1: "reversing
// changes made to <first parent>"). A squash keeps its branch's messages: a line there is doubtful (maybe)
// when a later one names a commit it doesn't hold, as the branch may have reverted its own revert. Doubt reads
// as landed: a doubtful line never undoes the commit asked about, but does undo a revert of it. A revert
// made by hand in other words isn't seen. Main's reverts are listed with git's other
// facts, one entry per repo holding the main they were read at: a newer main reads only the commits
// since, so each commit is read once; each revert keeps the full sha it names, the parent it kept (when
// it says so) and, for a merge, that merge's first parent. Null when git can't read them.
export function revertedBy(commit, main, cwd = HOME_CWD) {
  const A = fullShaOf(commit, cwd);
  const B = fullShaOf(main, cwd);
  if (!A || !B) return null;
  const k = `rv\0${gitCommonDirOf(cwd)}\0${shallowOf(cwd)}`;
  const was = factGet(k);
  let reverts = isObj(was) && was.main === B && Array.isArray(was.reverts) ? was.reverts : null;
  if (!reverts) {
    const from = isObj(was) && FULL_SHA.test(was.main ?? '') && Array.isArray(was.reverts) && ancestorOf(was.main, B, cwd) === true ? was : null;
    const r = gitStatus(['log', '-F', '--grep=This reverts commit ', '--format=%H%x00%B%x1e', from ? `${from.main}..${B}` : B], cwd);
    if (r.status !== 0) return null;
    // each revert: its sha, the sha it names (as written, 7 to 40 hex) and, for a merge's, the parent it kept
    const found = [];
    for (const rec of r.stdout.toString('utf8').split('\x1e')) {
      const [sha, body = ''] = rec.replace(/^\n+/, '').split('\0');
      if (!FULL_SHA.test(sha ?? '')) continue;
      const lines = [...body.matchAll(/^[ \t]*This reverts commit ([0-9a-f]{7,40})\b(?:,\s+reversing\s+changes\s+made\s+to\s+([0-9a-f]{7,40})\b)?/gm)];
      // oldest first, as GitHub's squash has them; what follows git merge --squash's own header is newest first
      const header = body.search(/^Squashed commit of the following:/m);
      const after = header < 0 ? -1 : lines.findIndex((m) => m.index > header);
      if (after >= 0) lines.push(...lines.splice(after).reverse());
      for (const m of lines) found.push({ sha, of: m[1], kept: m[2] ?? null });
    }
    // the commits they name, in one read: the full sha, and a merge's first parent
    const named = found.length ? gitBatch([...new Set(found.map((f) => f.of))], cwd) : new Map();
    if (!named) return null;
    const head = (o) => (o?.type === 'commit' ? o.bytes.toString('utf8').split('\n\n')[0] : null);
    const listed = found.map(({ sha, of, kept }) => {
      const o = named.get(of);
      const parents = [...(head(o) ?? '').matchAll(/^parent ([0-9a-f]{40,64})$/gm)].map((p) => p[1]);
      return { sha, m: head(o) === null ? null : o.oid, kept, p1: parents.length > 1 ? parents[0] : null };
    });
    // from the last line of each message back: once one names a commit the squash doesn't hold, those before it are doubtful
    const fresh = [];
    let relanded = null;
    for (const v of listed.reverse()) {
      fresh.unshift(v.sha === relanded ? { ...v, maybe: true } : v);
      if (listed.filter((o) => o.sha === v.sha).length < 2) continue;
      const on = v.m ? ancestorOf(v.m, v.sha, cwd) : false;
      if (on === null) return null;
      if (!on) relanded = v.sha;
    }
    reverts = [...fresh, ...(from ? from.reverts : [])];
    factSet(k, { main: B, reverts });
  }
  // whether a revert undoes x: it names x, or a merge that brought x, and kept a merge's first parent
  const undoes = (v, x) => {
    if (!v.m || v.m === v.sha || (v.m !== x && (!v.p1 || ancestorOf(x, v.m, cwd) !== true))) return false;
    if (v.p1 && !(v.kept && v.p1.startsWith(v.kept))) return false;
    return v.m === x || ancestorOf(x, v.p1, cwd) === false;
  };
  // whether a revert stands for sure (no revert of it may stand), or may stand (none of it stands for sure)
  const seen = new Map();
  const stands = (x, sure) => {
    const q = `${sure} ${x}`;
    if (!seen.has(q)) seen.set(q, !reverts.some((v) => (sure || !v.maybe) && v.sha !== x && undoes(v, x) && stands(v.sha, !sure)));
    return seen.get(q);
  };
  return reverts.find((v) => !v.maybe && undoes(v, A) && stands(v.sha, true))?.sha ?? null;
}
export const doneElsewhereSha = (id) => memo(`done-elsewhere:${id}`, () => { const de = doneElsewhereOf(tickets().get(id)); return de && doneElsewhereOnMain(de, factsRepo(id)) ? de.commit : null; });
// Whether a ticket's work is on main, and the commit: its own merge, else the commit it was closed
// done elsewhere at. What its dependents wait on, and what takes it out of the open graph.
export const landedSha = (id) => mergeShaFor(id) ?? doneElsewhereSha(id);
export const landedAt = (id) => mergedAt(id) ?? (doneElsewhereSha(id) ? Date.parse(doneElsewhereOf(tickets().get(id)).landed_at ?? '') || null : null);
// Closed done elsewhere and landed so (not merged itself): its record, else null.
export const landedElsewhere = (id) => (!mergeShaFor(id) && doneElsewhereSha(id) ? doneElsewhereOf(tickets().get(id)) : null);
// When the supervisor closed it (the line that wrote its record), in ms, else null: when its dependents
// could really go on, and where the Board files it (its evidence may be days older).
export const closedElsewhereAt = (id) => { const u = (tickets().get(id)?.updates ?? []).filter((x) => x.done_elsewhere).at(-1); return u ? Date.parse(u.at) || null : null; };
// When a ticket's dependents could start on it: its merge, else its close as done elsewhere.
export const freedAt = (id) => mergedAt(id) ?? (landedElsewhere(id) ? closedElsewhereAt(id) : null);
export const weight = (t) => (t.size === 'M' ? 2 : 1);

export function closures(ts) {
  const memo = new Map();
  const visit = (id, stack = new Set()) => {
    if (memo.has(id)) return memo.get(id);
    if (stack.has(id)) return new Set();
    stack.add(id);
    const o = new Set();
    for (const d of ts.get(id)?.depends_on ?? []) if (ts.has(d)) { o.add(d); for (const x of visit(d, stack)) o.add(x); }
    stack.delete(id);
    memo.set(id, o);
    return o;
  };
  for (const id of ts.keys()) visit(id);
  return memo;
}
export function findCycle(ts) {
  const state = new Map();
  const stack = [];
  const dfs = (id) => {
    state.set(id, 1);
    stack.push(id);
    for (const d of ts.get(id)?.depends_on ?? []) {
      if (!ts.has(d)) continue;
      if (state.get(d) === 1) return [...stack.slice(stack.indexOf(d)), d];
      if (!state.has(d)) { const c = dfs(d); if (c) return c; }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const id of ts.keys()) if (!state.has(id)) { const c = dfs(id); if (c) return c; }
  return null;
}
// Longest dependency chain, weighted S = 1, M = 2 (or by w: () => 1 counts tickets).
export function criticalPath(ts, w = weight) {
  const best = new Map();
  const longest = (id) => {
    if (best.has(id)) return best.get(id);
    let top = { len: 0, path: [] };
    for (const d of ts.get(id).depends_on ?? []) if (ts.has(d)) { const r = longest(d); if (r.len > top.len) top = r; }
    const res = { len: top.len + w(ts.get(id)), path: [...top.path, id] };
    best.set(id, res);
    return res;
  };
  let crit = { len: 0, path: [] };
  for (const id of ts.keys()) { const r = longest(id); if (r.len > crit.len) crit = r; }
  return crit;
}
// Dependency depth (0-based) of every ticket in a subgraph without cycles.
export function levels(ts) {
  const level = new Map();
  const lvl = (id) => {
    if (level.has(id)) return level.get(id);
    const deps = (ts.get(id).depends_on ?? []).filter((d) => ts.has(d));
    const v = deps.length ? 1 + Math.max(...deps.map(lvl)) : 0;
    level.set(id, v);
    return v;
  };
  for (const id of ts.keys()) lvl(id);
  return level;
}

/* globs start */
// touches entries: a plain path matches itself and everything beneath it; globs use * ** ? {a,b}.
export const escRe = (s) => s.replace(/[.+^$()|[\]\\]/g, '\\$&');
export const hasWild = (g) => /[*?{[]/.test(g);
export const unbalanced = (g) => (g.match(/\{/g) ?? []).length !== (g.match(/\}/g) ?? []).length;
// Each glob is compiled once per process, keyed by its text: coverage asks every glob about every
// tracked path, and compiling per call made 50k paths x 30 globs take seconds.
export const globCache = new Map();
export function globToRegex(g) {
  const hit = globCache.get(g);
  if (hit) return hit;
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const end = g.indexOf('}', i);
      if (end === -1) { re += '\\{'; continue; }
      re += `(${g.slice(i + 1, end).split(',').map(escRe).join('|')})`;
      i = end;
    } else re += escRe(c);
  }
  const rx = new RegExp(`^${re}$`);
  globCache.set(g, rx);
  return rx;
}
export const trimSlash = (p) => p.replace(/\/+$/, '');
export const staticPrefix = (g) => { const i = g.search(/[*?{[]/); return i === -1 ? g : g.slice(0, i); };
// One matcher per touches entry or glob, built once per process and kept by its text.
export const matcherCache = new Map();
export function globMatcher(entry) {
  let m = matcherCache.get(entry);
  if (!m) {
    if (!hasWild(entry)) { const e = trimSlash(entry), under = `${e}/`; m = (file) => file === e || file.startsWith(under); }
    else { const rx = globToRegex(entry); m = (file) => rx.test(file); }
    matcherCache.set(entry, m);
  }
  return m;
}
export const pathMatches = (entry, file) => globMatcher(entry)(file);
// Conservative: may report an overlap that isn't real, never misses one. A plain path covers what is
// beneath it, so a glob may meet it there (src/a and src/*/x.js, both src/a/x.js). A name only files go by
// (x.js, Gemfile, .gitignore) has nothing beneath it; a folder named so (next.js) is written with its slash.
export function globsOverlap(a, b) {
  if (!hasWild(a) && !hasWild(b)) { const x = trimSlash(a), y = trimSlash(b); return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`); }
  if (!hasWild(a)) {
    const at = trimSlash(a), under = `${at}/`, pre = staticPrefix(b);
    if (pathMatches(b, at) || pre.startsWith(under)) return true;
    if (!under.startsWith(pre) || /(?<!\*\*)\/$/.test(b)) return false;
    const ext = /[^/]\.(?:[cm]?[jt]sx?|vue|svelte|json[5cl]?|mdx?|txt|rst|html?|s?css|sass|less|ya?ml|toml|xml|ini|conf|cfg|env|enc|lock|sql|graphql|proto|tf|sh|bash|zsh|py|rb|erb|haml|slim|rake|gemspec|ru|gradle|prisma|go|mod|sum|rs|java|kts?|swift|php|cs|c|h|cc|cpp|hpp|exs?|patch|diff|snap|log|csv|tsv|pdf|svg|png|jpe?g|gif|webp|avif|ico|mp[34]|webm|woff2?|ttf|otf)$/i;
    const name = /(?:^|\/)(?:(?:Gem|Rake|Docker|Make|Proc|Brew|Pod|Cap|Guard|Just|Vagrant|Jenkins|Caddy)file|LICENSE|README|CHANGELOG|CODEOWNERS|\.rspec|\.(?:git)?keep|\.env(?:\.[a-z.]+)?|\.[a-z-]{2,}(?:ignore|modules|rc|versions?|attributes|config))$/;
    if (at === a && (ext.test(at) || name.test(at))) return false;
    // b goes beneath when a head of it, cut after a slash or a **, matches the folder
    const head = (h) => globToRegex(h).test(under);
    for (let i = pre.length; i < b.length; i++) {
      const end = b[i] === '{' ? b.indexOf('}', i) : -1;
      if (end !== -1) {
        for (const alt of b.slice(i + 1, end).split(',')) {
          for (let k = alt.indexOf('/'); k !== -1; k = alt.indexOf('/', k + 1)) if (head(`${b.slice(0, i)}{${alt.slice(0, k + 1)}}`)) return true;
        }
        i = end;
      } else if (b[i] === '/') { if (head(b.slice(0, i + 1))) return true; }
      else if (b.startsWith('**', i)) { i++; if (head(b.slice(0, i + 1))) return true; }
    }
    return false;
  }
  if (!hasWild(b)) return globsOverlap(b, a);
  const pa = staticPrefix(a), pb = staticPrefix(b);
  return pa.startsWith(pb) || pb.startsWith(pa);
}
/* globs end */
/* coverage start */
// Component lines: every tracked path matches exactly one component's owns, once the
// kit's own line (devteam) is set aside. Pure: the caller reads the tree and the settings, so the
// four places that enforce this (validate, check-pr and merge, observe-metrics, check-ticket) run
// the same function on the same kind of input.
//
// Who owns one path: 'devteam' alone when it lies in the kit's line, else every component whose
// owns match it. A sole component with no owns owns everything devteam doesn't; with two or more,
// a component without owns owns nothing (validate says why). onHit(name, glob) counts glob hits.
// coverage, prefixOwners, coverageReport and checkTicket's footprint all ask this one function.
// The lines compiled: each glob's matcher looked up once, not once per path.
export const compileLines = (components, devteamLine) => ({
  dev: devteamLine.map(globMatcher),
  sole: components.length === 1,
  comps: components.map((c) => ({ name: c.name, bare: c.owns === undefined, globs: (c.owns ?? []).map((g) => [g, globMatcher(g)]) })),
});
// The kit's own line is set aside before any component is asked: a path in it is devteam's
// alone, so a project line over docs/** coexists with the kit at docs/devteam/** with no contest,
// and a glob reaching into it claims nothing there.
export function ownersIn(p, L, onHit) {
  if (L.dev.some((m) => m(p))) return ['devteam'];
  const owners = [];
  for (const c of L.comps) {
    if (c.bare) { if (L.sole) owners.push(c.name); continue; }
    let mine = false;
    for (const [g, m] of c.globs) if (m(p)) { mine = true; if (onHit) onHit(c.name, g); }
    if (mine) owners.push(c.name);
  }
  return owners;
}
export const ownersOf = (p, components, devteamLine, onHit = null) => ownersIn(p, compileLines(components, devteamLine), onHit);
export function coverage(paths, components, devteamLine) {
  const hits = new Map();
  for (const c of components) for (const g of c.owns ?? []) hits.set(`${c.name}\0${g}`, 0);
  const count = (name, g) => hits.set(`${name}\0${g}`, hits.get(`${name}\0${g}`) + 1);
  const L = compileLines(components, devteamLine);
  const unowned = [];
  const contested = [];
  for (const p of paths) {
    const owners = ownersIn(p, L, count);
    if (owners[0] === 'devteam') continue;
    if (!owners.length) unowned.push(p);
    // a contest names the globs that collide, so the fix can say which to narrow
    else if (owners.length > 1) { const globs = []; ownersIn(p, L, (n, g) => globs.push([n, g])); contested.push([p, owners, globs]); }
  }
  const empty = [...hits].filter(([, n]) => n === 0).map(([k]) => k.slice(k.indexOf('\0') + 1));
  return { unowned, contested, empty, case_collisions: caseCollisions(paths) };
}
// Two tracked paths that differ only by case break a checkout on macOS and Windows.
export function caseCollisions(paths) {
  const by = new Map();
  for (const p of paths) { const k = p.toLowerCase(); if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  return [...by.values()].filter((g) => g.length > 1).map((g) => [...g].sort());
}
// The owner to suggest for an unowned folder: the owner of the first owned path (in tree order) in
// that folder, else in the nearest folder above it; the repo root suggests nothing. One pass over
// the tree indexes the first owned path under every folder, so each path's owner is asked once,
// however many folders are unowned. ownerOf(p) is the owner to name, or null.
export function ownerSuggestions(paths, unowned, ownerOf) {
  const first = new Map();
  for (const p of paths) {
    if (unowned.has(p)) continue;
    let who;
    for (let i = p.indexOf('/'); i !== -1; i = p.indexOf('/', i + 1)) {
      const d = p.slice(0, i + 1);
      if (first.has(d)) continue;
      if (who === undefined) who = ownerOf(p);
      if (!who) break;
      first.set(d, who);
    }
  }
  return (dir) => {
    for (let d = dir; d && d !== './'; d = d.slice(0, d.slice(0, -1).lastIndexOf('/') + 1)) if (first.has(d)) return first.get(d);
    return null;
  };
}
// Who owns a touches entry's static prefix (the part before its first wildcard), by ownersOf.
// Null when there is no prefix (`**/*.rb` could be anywhere). A plain path is a folder and what is
// in it, as in touches, so both the path and the path with a trailing slash are asked.
export function prefixOwners(entry, components, devteamLine) {
  const pre = staticPrefix(entry);
  if (!pre) return null;
  const probes = hasWild(entry) ? [pre] : [trimSlash(pre), `${trimSlash(pre)}/`];
  return [...new Set(probes.flatMap((p) => ownersOf(p, components, devteamLine)))];
}
/* coverage end */
/* parts start */
// Parts of a file, read by line (spec: what a part is). A touches entry may name one of any file:
// path#name, or path#+name for a part the ticket adds.
export const PART_NAME = /^[A-Za-z0-9_$.-]+$/;
export const touchPath = (entry) => { const i = entry.indexOf('#'); return i === -1 ? entry : entry.slice(0, i); };
export const touchPart = (entry) => { const i = entry.indexOf('#'); if (i === -1) return null; const p = entry.slice(i + 1); return { name: p.replace(/^\+/, ''), added: p.startsWith('+') }; };
export const PART_MARK = /^\s*(?:\/\*|<!--)\s*([A-Za-z0-9_$.-]+)\s+(start|end)\s*(?:\*\/|-->)\s*$/;
// a line comment's marker (# for Ruby, Python, shell, YAML; // and -- for others), outside Markdown,
// where # name start is a heading
export const PART_MARK_LINE = /^\s*(?:#|\/\/|--)\s*([A-Za-z0-9_$.-]+)\s+(start|end)\s*$/;
export const isMarkdown = (file) => /\.(?:md|mdx|markdown|mdown|mkd)$/i.test(file);
// files whose top-level JavaScript or TypeScript declarations are parts (other files: regions only)
export const hasDecls = (file) => /\.(?:[cm]?[jt]sx?|html?|vue|svelte|astro)$/i.test(file);
export const partMark = (line, file) => line.match(PART_MARK) ?? (isMarkdown(file) ? null : line.match(PART_MARK_LINE));
// a top-level JavaScript or TypeScript declaration at column 0
export const PART_DECL = /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:(?:async\s+)?function(?:\s*\*\s*|\s+)([A-Za-z_$][\w$]*)|(?:(?:abstract\s+)?class|interface|(?:const\s+)?enum|type(?=\s+[A-Za-z_$][\w$]*\s*[=<])|const|let|var)\s+([A-Za-z_$][\w$]*))/;
export const PART_COMMENT = /^(?:\/\/|\/\*| ?\*)/;
export const headingSlug = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replace(/ /g, '-');
// { places: Map name -> [{from, to}] (1-based, inclusive), owner: line -> leaf key, lines, n }. The
// leaves partition the file: each declaration's or heading's own lines, and the rest by region. A
// leaf is keyed by its path (a heading's ancestor headings; a declaration's enclosing regions), its
// name and its count among places with that path and name, so a same-named place added elsewhere
// never renumbers it: d:<path/>name#k, r:<region> for a region's rest, r: for the file's.
export function fileParts(text, file) {
  const lines = text.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const n = lines.length;
  const places = new Map();
  const add = (name, from, to) => { if (!places.has(name)) places.set(name, []); places.get(name).push({ from, to }); };
  const owner = new Array(n + 1).fill(null); // line -> own leaf key (declaration or heading), else null
  const count = new Map();
  const own = (path, name, from, to) => { const id = `${path.length ? `${path.join('/')}/` : ''}${name}`; const k = (count.get(id) ?? 0) + 1; count.set(id, k); const key = `d:${id}#${k}`; for (let i = from; i <= to; i++) owner[i] = key; return key; };
  // regions
  const open = new Map();
  const regions = [];
  for (let i = 1; i <= n; i++) {
    const m = partMark(lines[i - 1], file);
    if (!m) continue;
    if (m[2] === 'start') { if (!open.has(m[1])) open.set(m[1], i); }
    else if (open.has(m[1])) { regions.push({ name: m[1], from: open.get(m[1]), to: i }); add(m[1], open.get(m[1]), i); open.delete(m[1]); }
  }
  const isMark = (i) => !!partMark(lines[i - 1], file);
  // only a marker at column 0 ends a declaration; an indented one sits inside a body
  const isMark0 = (i) => isMark(i) && !/^\s/.test(lines[i - 1]);
  if (isMarkdown(file)) {
    const heads = [];
    let fence = null;
    for (let i = 1; i <= n; i++) {
      const l = lines[i - 1];
      const f = l.match(/^\s{0,3}(`{3,}|~{3,})/);
      if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
      if (fence) continue;
      // the title without its closing #s, trimmed by hand: a regex for it backtracks on long lines
      const h = l.match(/^(#{1,6})\s+/);
      if (h) {
        let t = l.slice(h[0].length).trimEnd(), e = t.length;
        while (e > 0 && t[e - 1] === '#') e--;
        heads.push({ i, level: h[1].length, name: headingSlug(t.slice(0, e).trimEnd()) });
      }
    }
    const above = [];
    for (let j = 0; j < heads.length; j++) {
      const h = heads[j];
      while (above.length && above[above.length - 1].level >= h.level) above.pop();
      let to = n;
      for (let k = j + 1; k < heads.length; k++) if (heads[k].level <= h.level) { to = heads[k].i - 1; break; }
      add(h.name, h.i, to);
      const ownTo = j + 1 < heads.length ? heads[j + 1].i - 1 : n;
      own(above.map((a) => a.name), h.name, h.i, ownTo);
      above.push(h);
    }
  } else {
    const html = /\.html?$/i.test(file);
    const decls = [];
    if (hasDecls(file)) for (let i = 1; i <= n; i++) { const m = lines[i - 1].match(PART_DECL); if (m) decls.push({ i, name: m[1] ?? m[2] }); }
    // a declaration starts at the comment lines directly above it
    for (const d of decls) { d.from = d.i; while (d.from > 1 && PART_COMMENT.test(lines[d.from - 2]) && !isMark(d.from - 1) && !PART_DECL.test(lines[d.from - 2])) d.from--; }
    for (let j = 0; j < decls.length; j++) {
      const d = decls[j];
      const stop = j + 1 < decls.length ? Math.max(decls[j + 1].from, d.i + 1) : n + 1;
      let to = d.i;
      while (to + 1 < stop && !isMark0(to + 1) && !(html && lines[to].startsWith('<'))) to++;
      const from = Math.max(d.from, j ? decls[j - 1].i + 1 : 1);
      add(d.name, from, to);
      own(regions.filter((r) => r.from < d.i && d.i < r.to).sort((a, b) => a.from - b.from).map((r) => r.name), d.name, from, to);
    }
  }
  // the rest: lines no declaration or heading owns, by innermost region
  // keyed by the regions round it too, so a region moved into another is a different leaf
  const restKey = (i) => {
    const round = regions.filter((r) => r.from <= i && i <= r.to).sort((a, b) => a.from - b.from || b.to - a.to);
    return round.length ? `r:${round.map((r) => r.name).join('/')}` : 'r:';
  };
  for (let i = 1; i <= n; i++) if (!owner[i]) owner[i] = restKey(i);
  return { places, regions, owner, lines, n };
}
// The leaf keys a named part covers in these parts: every leaf with a line inside one of its places.
export function partLeaves(P, name) {
  const s = new Set();
  for (const pl of P.places.get(name) ?? []) for (let i = pl.from; i <= pl.to; i++) s.add(P.owner[i]);
  return s;
}
// Whether a named part holds every leaf but the file's rest: naming it is naming the whole file,
// so it overlaps every part, a new one too (a title heading, a region round everything).
export function wholeLike(P, name) {
  P.wholeLike ??= new Map();
  if (!P.wholeLike.has(name)) {
    const L = partLeaves(P, name);
    let all = L.size > 0;
    for (let i = 1; all && i <= P.n; i++) all = P.owner[i] === 'r:' || L.has(P.owner[i]);
    P.wholeLike.set(name, all);
  }
  return P.wholeLike.get(name);
}
// Each leaf's text, trailing blank lines dropped. A rest (the file's, a region's) is in runs, the
// blank lines at a run's edges left out (inside one they are content: a YAML block, a heredoc), and
// a mark where another leaf's lines come between two of its lines, so a part put in the middle of
// the rest (between two imports, into a region's body) changes it.
export function leafTexts(P) {
  const m = new Map();
  let last = null;
  for (let i = 1; i <= P.n; i++) {
    const k = P.owner[i], l = P.lines[i - 1], blank = !l.trim();
    if (k.startsWith('r:') && blank && last !== k) continue;
    const cut = k.startsWith('r:') && m.has(k) && last !== k;
    m.set(k, m.has(k) ? `${cut ? `${trimBlankEnd(m.get(k))}\n\u241e` : m.get(k)}\n${l}` : l);
    if (!blank) last = k;
  }
  for (const [k, v] of m) m.set(k, trimBlankEnd(v));
  return m;
}
// A text without its trailing blank (whitespace-only) lines, its first line kept. A loop, not a
// regex: /(?:\n\s*)+$/ backtracks exponentially on a run of blank lines followed by more text.
export function trimBlankEnd(s) {
  let e = s.length;
  for (let i = s.lastIndexOf('\n'); i >= 0 && !s.slice(i + 1, e).trim(); i = i ? s.lastIndexOf('\n', i - 1) : -1) e = i;
  return s.slice(0, e);
}
// The leaves of a file that changed between two texts and that none of the named parts covers. A
// leaf the base has is judged by the base: only a part named there covers it, so widening a part at
// the head (a region moved round a function, a heading demoted under a named one) covers nothing
// more. A leaf only the head has is judged by the head: a function added inside a named region is
// the region's, and a part the ticket adds (+name) covers its own leaves, unless the base has it.
// generated: names of the file's generated regions (kit-889): a rest whose innermost region is one is
// a tool's to write, never a change, but only for a region the base already has at that path, with as
// many spans of that name at the base as at the head: a region the change adds, duplicates or nests
// anew is authored (final-1 F1). A declaration or region inside it still counts.
export function partsChanged(baseText, headText, file, named, generated = []) {
  const B = fileParts(baseText ?? '', file), H = fileParts(headText ?? '', file);
  const tb = leafTexts(B), th = leafTexts(H);
  const covB = new Set(), covH = new Set();
  for (const x of named) {
    if (!x.added) for (const k of partLeaves(B, x.name)) covB.add(k);
    if (!x.added || !B.places.has(x.name)) for (const k of partLeaves(H, x.name)) covH.add(k);
  }
  const gap = new Set([...new Set([...tb.keys(), ...th.keys()])].filter((k) => tb.get(k) !== th.get(k) && !(tb.has(k) ? covB : covH).has(k)));
  // What the leaves' texts miss is where the leaves are, judged by content, not by a diff. With no
  // part named every changed or new leaf is in the gap already, unless a generated rest is dropped.
  if (named.length || generated.length) {
    const names = new Set(named.filter((x) => !x.added).map((x) => x.name));
    // A place's children in order, blank lines skipped: a leaf by kind, name and count (its path
    // dropped, so a place moved whole reads the same), each run of one leaf's lines once.
    const children = (P, pl) => {
      const out = [];
      let last = null;
      for (let i = pl.from; i <= pl.to; i++) {
        if (!P.lines[i - 1].trim()) continue;
        const k = P.owner[i];
        if (k === last) continue;
        last = k;
        out.push(k.startsWith('d:') ? `d:${k.slice(2).split('/').pop()}` : `r:${k.slice(2).split('/').pop()}`);
      }
      return out.join('\n');
    };
    // A place the ticket doesn't name whose children changed: a part added inside it (a region in
    // another's region, a sub-heading under another's heading), one taken out, or its parts
    // reordered. Not a place that holds the whole file (whole-like: naming it overlaps every part,
    // so no other ticket runs beside it); a change inside it is still its parts'.
    for (const [name, pls] of B.places) {
      if (names.has(name) || wholeLike(B, name)) continue;
      const hp = H.places.get(name) ?? [];
      pls.forEach((pl, i) => { if (hp[i] && children(B, pl) !== children(H, hp[i])) gap.add(`p:${name}`); });
    }
    // The order of the leaves no named part covers at the base, through the whole file: moving
    // one's own parts is free, moving another ticket's (into a named part too) is a change to it.
    const keep = (k) => tb.has(k) && th.has(k) && !covB.has(k);
    const order = (P) => { const out = []; for (let i = 1; i <= P.n; i++) { const k = P.owner[i]; if (P.lines[i - 1].trim() && keep(k) && out[out.length - 1] !== k) out.push(k); } return out; };
    const ob = order(B), oh = order(H);
    if (ob.join('\n') !== oh.join('\n') && ob.length * oh.length > 4e7) {
      // too many leaves to find which moved (a table's worth): the first one out of place
      let i = 0;
      while (ob[i] === oh[i]) i++;
      gap.add(`m:${ob[i] ?? oh[i]}`);
    } else if (ob.join('\n') !== oh.join('\n')) {
      // the base leaves off the longest common order: the ones that moved
      const L = Array.from({ length: ob.length + 1 }, () => new Int32Array(oh.length + 1));
      for (let i = ob.length - 1; i >= 0; i--) for (let j = oh.length - 1; j >= 0; j--) L[i][j] = ob[i] === oh[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      for (let i = 0, j = 0; i < ob.length;) {
        if (j < oh.length && ob[i] === oh[j]) { i++; j++; } else if (j < oh.length && L[i][j + 1] > L[i + 1][j]) j++; else gap.add(`m:${ob[i++]}`);
      }
    }
  }
  const sameSpans = (g) => { const n = B.places.get(g)?.length ?? 0; return n > 0 && n === (H.places.get(g)?.length ?? 0); };
  const genRest = (k) => { if (!k.startsWith('r:')) return false; const g = k.slice(2).split('/').pop(); return generated.includes(g) && sameSpans(g) && tb.has(k); };
  return [...gap].filter((k) => !genRest(k) && !(k.startsWith('p:') && generated.includes(k.slice(2)) && sameSpans(k.slice(2))) && !(k.startsWith('m:') && genRest(k.slice(2))));
}
// A leaf key in words: a declaration's or heading's name, or whose rest it is.
export const leafWords = (k) => (k.startsWith('p:') ? `${k.slice(2)} (a part added, taken out or reordered inside it)` : k.startsWith('m:') ? `${leafWords(k.slice(2))} (moved)` : k === 'r:' ? "the file's rest" : k.startsWith('r:') ? `region ${k.slice(2)}'s rest` : k.slice(2).replace(/#\d+$/, ''));
/* parts end */
// Parts of a file at a repo's main, read once per process and only for a file some entry names a
// part of, or that a dependency's two tickets both claim (validate's big-file warning): null when this machine can't read the repo or its main has no such file (a folder too).
export const partsAtMainCache = new Map();
export function partsAtMain(repoName, file) {
  const k = `${repoName}\0${file}`;
  if (!partsAtMainCache.has(k)) {
    let P = null;
    if (repoReadable(repoName)) {
      const R = repo(repoName);
      const ref = R.mainRef();
      const text = ref ? R.git(['cat-file', 'blob', `${ref}:${file}`]) : null;
      if (text !== null) P = fileParts(text, file);
    }
    partsAtMainCache.set(k, P);
  }
  return partsAtMainCache.get(k);
}
// Whether settings.split_files lists a file: one the project expects many tickets to change, so a
// whole-file claim on it that orders two tickets warns whatever its size (validate). Any file may be
// named by part; this list no longer decides that.
export const isSplitFile = (file, s = loadSettings()) => Array.isArray(s.split_files) && s.split_files.some((g) => typeof g === 'string' && pathMatches(g, file));
// A file this long at main is big: a whole-file claim on it that orders two tickets warns (validate).
export const BIG_FILE_LINES = 1500;
// A test file, by the usual layouts: a test/, tests/, spec/, __tests__/, e2e/ or cypress/ folder, or a
// name like x.test.js, x.spec.ts, x_test.go, x_spec.rb, test_x.py, XTest.java or XTests.swift.
export const TEST_FILE_RE = /(^|\/)(test|tests|spec|__tests__|e2e|cypress)\/|[._](test|spec)\.[a-z0-9]+$|(^|\/)test_[^/]+\.py$|[a-z0-9]Tests?\.(java|kt|swift|cs|scala)$/;
// The text a done-when quotes: `code` spans and "strings" (straight or curly). Each quote is taken
// whole, whatever its length, so a short one can't pair its closing mark with the next one's opening;
// then those of 4 to 80 characters are kept, less a path or a command line, which name what runs,
// not what a test asserts. Those exclusions only ever miss a warning (UI text such as "3/4" too).
export function doneWhenQuotes(t) {
  const out = new Set();
  for (const d of t.done_when ?? []) {
    if (typeof d !== 'string') continue;
    for (const m of d.matchAll(/`([^`\n]*)`|"([^"\n]*)"|\u201c([^\u201d\n]*)\u201d/g)) {
      const q = (m[1] ?? m[2] ?? m[3]).trim();
      if (q.length < 4 || q.length > 80 || q.includes('/') || /^(node|npm|npx|git|bin\/|bundle|yarn|pnpm|make|cd|devteam)\b/.test(q)) continue;
      out.add(q);
      if (out.size >= 12) return [...out];
    }
  }
  return [...out];
}
// [quote, test files at main that hold it and no touches entry of t covers], for each quote that has
// any. One grep for all of a ticket's quotes, at the repo's root (a ref's grep searches only below the
// directory it runs in), as fixed strings, text files only. A path#part entry covers its whole file:
// the test may assert the text anywhere in it, and naming the file is what lets the ticket change it.
export function testsOutsideTouches(t) {
  const rn = repoOfTicketLink(t);
  if (!repoReadable(rn)) return [];
  const R = repo(rn);
  const ref = R.mainRef();
  const quotes = doneWhenQuotes(t);
  if (!ref || !quotes.length) return [];
  const covered = (f) => (t.touches ?? []).some((g) => { const p = trimSlash(touchPath(g)); return pathMatches(p, f) || f.startsWith(`${p}/`); });
  const out = (R.git(['grep', '-I', '-o', '-F', ...quotes.flatMap((q) => ['-e', q]), ref, '--'], R.root) ?? '').split('\n').filter(Boolean);
  const by = new Map();
  for (const line of out) {
    const rest = line.slice(ref.length + 1);
    const i = rest.indexOf(':');
    if (i < 0) continue;
    const f = rest.slice(0, i), q = rest.slice(i + 1);
    if (!TEST_FILE_RE.test(f) || covered(f) || !quotes.includes(q)) continue;
    if (!by.has(q)) by.set(q, new Set());
    by.get(q).add(f);
  }
  return quotes.filter((q) => by.has(q)).map((q) => [q, [...by.get(q)]]);
}
// Whether two touches entries of tickets in one repo can collide (D4, ready). Paths that don't
// overlap never do, nor do two that share only files a tool writes (generated_files) and don't both
// name one; a whole file or a glob overlaps otherwise. Two parts of one file: names that
// exist at main collide when they cover a common leaf there; a name not there yet (path#+name, or
// one a dependency adds) is compared by name, and collides with a part main has only when that part
// holds the whole file (wholeLike: a title heading, a region round everything). A repo this
// machine can't read, or a file main lacks, collides.
export function touchesOverlap(a, b, repoName) {
  const pa = touchPath(a), pb = touchPath(b);
  if (!globsOverlap(pa, pb) || meetOnlyInGenerated(pa, pb, repoName)) return false;
  const xa = touchPart(a), xb = touchPart(b);
  if (!xa || !xb || trimSlash(pa) !== trimSlash(pb) || hasWild(pa)) return true;
  const P = partsAtMain(repoName, trimSlash(pa));
  if (!P) return true;
  const ma = !xa.added && P.places.has(xa.name), mb = !xb.added && P.places.has(xb.name);
  // kit-889: a generated region (generated_regions) covers its leaves at main less its own rest, a
  // tool's to write; one not at main covers nothing.
  const gen = generatedRegionsFor(repoName, trimSlash(pa));
  if (gen.includes(xa.name) || gen.includes(xb.name)) {
    const covers = (x, m) => (!m ? new Set() : gen.includes(x.name) ? new Set([...partLeaves(P, x.name)].filter((k) => !(k.startsWith('r:') && gen.includes(k.slice(2).split('/').pop())))) : null);
    const ca = covers(xa, ma), cb = covers(xb, mb);
    if (ma && mb) { const lb = cb ?? partLeaves(P, xb.name); for (const k of ca ?? partLeaves(P, xa.name)) if (lb.has(k)) return true; return false; }
    if (ma !== mb) { const [x, c] = ma ? [xa, ca] : [xb, cb]; return c ? c.size > 0 : wholeLike(P, x.name); }
    return false;
  }
  if (!ma && !mb) return xa.name === xb.name;
  if (ma !== mb) return wholeLike(P, ma ? xa.name : xb.name);
  const la = partLeaves(P, xa.name);
  for (const k of partLeaves(P, xb.name)) if (la.has(k)) return true;
  return false;
}
/* claim-fit start */
// Whether each entry of a ticket's touches still fits its repo's main (claim-fit@1,
// test/contracts/claim-fit.md): the entry at its judged commit against main now. It decides nothing and
// writes nothing but its cache.
//
// What a judgement is kept under in the ticket's judged field: a touches entry and a name in the
// ticket's documents never share one (doc: true).
export const judgeKey = (name, { doc = false } = {}) => `${doc ? 'doc' : 'entry'}:${name}`;
// a ticket's first line, the one the fold kept if a second was written: what it was made with is not on updates
const ticketMade = (t) => memo('ticket-made', () => { const m = new Map(); for (const l of readLog().lines) if (l.type === 'ticket' && l.op === 'new') (m.get(l.id) ?? m.set(l.id, []).get(l.id)).push(l); return m; }).get(t.id)?.find((l) => l.at === t.created_at && l.by === t.created_by);
// Every judgement of a ticket, the last of each key: Map key -> { commit, why, when, by }. Each ticket line
// carries one, so they are gathered from every line that counted: the folded field is only the last.
export function judgements(t) {
  const made = ticketMade(t);
  const all = new Map();
  for (const u of [{ at: t.created_at, by: t.created_by, judged: made?.judged }, ...(t.updates ?? [])]) if (isObj(u.judged)) for (const [k, v] of Object.entries(u.judged)) all.set(k, { commit: v?.at, why: v?.why, when: u.at, by: u.by });
  return all;
}
// When each entry of a ticket's touches appeared (the first line of its unbroken run in touches) and,
// if it was judged since, the commit it was judged at: Map entry -> { since, judged }.
function entrySpans(t) {
  const made = ticketMade(t)?.touches;
  const since = new Map(), all = judgements(t);
  for (const u of [{ at: t.created_at, touches: made }, ...(t.updates ?? [])]) {
    if (!Array.isArray(u.touches)) continue;
    for (const e of since.keys()) if (!u.touches.includes(e)) since.delete(e);
    for (const e of u.touches) if (!since.has(e)) since.set(e, u.at);
  }
  return new Map((t.touches ?? []).map((e) => {
    const s = since.get(e) ?? t.created_at, j = all.get(judgeKey(e));
    return [e, { since: s, judged: j && j.when >= s ? j.commit ?? 'none' : null }];
  }));
}
// A file's parts, as fileParts names them: Map name -> its text's hash for a name in want, else null. A file is
// read at many commits, some of them millions of bytes, so only what want asks for is parsed: the lines from
// the declaration before it to the one after, which decide where it starts and ends. The text is compared
// between two files, so without export, indentation and trailing blank lines.
const DECL_ALL = new RegExp(PART_DECL.source.replaceAll('\\s', '[ \\t]'), 'gm');
function partTexts(text, file, want) {
  const spans = new Map(), parts = new Map(), open = new Map();
  parts.marks = new Set(); // the names that are a marked region
  const keep = (P, name, line) => { for (const { from, to } of P.places.get(name) ?? []) if (line === null || (from <= line && line <= to)) (spans.get(name) ?? spans.set(name, []).get(name)).push(trimBlankEnd(P.lines.slice(from - 1, to).map((l) => l.trimStart().replace(/^export\s+(?:default\s+)?/, '')).join('\n'))); };
  if (isMarkdown(file)) {
    const P = fileParts(text, file);
    for (const n of P.places.keys()) { parts.set(n, null); if (want.has(n)) keep(P, n, null); }
    for (const l of P.lines) { const m = partMark(l, file); if (m) parts.marks.add(m[1]); }
    for (const l of P.lines) if (/^#{1,6}\s/.test(l)) parts.marks.delete(headingSlug(l.replace(/^#+\s+/, '').trimEnd().replace(/#+$/, '').trimEnd()));
  } else {
    // the word first, then its line: far fewer lines are looked at
    for (const x of text.matchAll(/(?:start|end)[ \t]*(?:\*\/|-->)?[ \t\r]*$/gm)) {
      const from = text.lastIndexOf('\n', x.index) + 1, till = x.index + x[0].length;
      const m = partMark(text.slice(from, till), file);
      if (m?.[2] === 'start') { if (!open.has(m[1])) open.set(m[1], from); }
      else if (m && open.has(m[1])) {
        parts.set(m[1], null);
        parts.marks.add(m[1]);
        if (want.has(m[1])) keep(fileParts(text.slice(open.get(m[1]), till), file), m[1], 1);
        open.delete(m[1]);
      }
    }
    const decls = hasDecls(file) ? [...text.matchAll(DECL_ALL)] : [];
    decls.forEach((m, i) => {
      const n = m[1] ?? m[2];
      parts.marks.delete(n);
      if (!parts.has(n)) parts.set(n, null);
      if (!want.has(n)) return;
      const from = i ? decls[i - 1].index : 0, end = i + 1 < decls.length ? text.indexOf('\n', decls[i + 1].index) : -1;
      const cut = text.slice(from, end < 0 ? text.length : end);
      keep(fileParts(cut, file), n, cut.slice(0, m.index - from).split('\n').length);
    });
  }
  // a bare heading or a region with nothing in it says nothing about where it went
  const bare = (s) => s.split('\n').filter((l) => l.trim() && !partMark(l, file)).length <= (isMarkdown(file) && /^#{1,6}\s/.test(s) ? 1 : 0);
  for (const [n, s] of spans) parts.set(n, s.every(bare) ? null : sha256(s.join('\n\0')));
  return parts;
}
const FIT_CACHE = 2; // raise it when a rule below changes: what an older rule kept is not read
const FIT_NEAR = 5; // a name declared in more files than this says nothing about where a part went
// a person's git settings would add these to each line
const PLAIN_GREP = ['--no-line-number', '--no-column', '--no-color', '--no-recurse-submodules'];
const NO_PATH = /[\n\r]/; // git is asked for paths a line each: one with a newline is read as not there
const fitMemo = new Map();
const fitFile = (R, what) => path.join(runDir, 'cache', 'claim-fit', `${slug(R.name)}-${what}.json`);
const fitRead = (file, head) => { try { const j = readJson(file); return isObj(j) && JSON.stringify(j.head) === JSON.stringify(head) ? j : null; } catch { return null; } };
const fitWrite = (file, v) => { if (process.env.DEVTEAM_ROLE !== 'operator') try { writeJsonAtomic(file, v); } catch {} };
// Main's paths as they came and went, first parent by first parent: { log (oldest first), pos (sha ->
// place in it), events (path -> [[place, added]…]) }. Kept by repo; a later main adds to it.
function fitHistory({ R, main, log: whole }, upto) {
  const all = [...whole].reverse(), log = [...upto].reverse();
  const pos = new Map(all.map((c, i) => [c.sha, i]));
  // an earlier main: what came after it hasn't happened
  const seen = (events) => ({ log, pos, events: new Map(log.length === all.length ? events : [...events].map(([p, ev]) => [p, ev.filter((e) => e[0] < log.length)]).filter(([, ev]) => ev.length)) });
  const head = [FIT_CACHE, R.commonDir, shallowOf(R.root)];
  const file = fitFile(R, 'history');
  const was = fitRead(file, head);
  const from = was && pos.has(was.main) && all[was.at]?.sha === was.main ? was : null;
  if (from?.main === main) return seen(Object.entries(from.events));
  const o = R.git(['-c', 'log.showRoot=true', '-c', 'log.diffMerges=separate', '-c', 'log.showSignature=false', 'log', '--first-parent', '-m', '--ignore-submodules=none', '--diff-filter=AD', '--name-status', '--no-renames', '-z', '--format=%H', from ? `${from.main}..${main}` : main]);
  if (o === null) throw FAILED;
  const events = new Map(from ? Object.entries(from.events) : []);
  const fresh = [];
  let at = -1;
  // NUL by NUL, so no path is quoted: a commit, then a letter and a path for each change
  for (let i = 0, xs = o.split('\0'); i < xs.length; i++) {
    const x = xs[i].trim();
    if (FULL_SHA.test(x)) at = pos.get(x) ?? -1;
    else if (x === 'A' || x === 'D') { const p = xs[++i]; if (at >= 0 && !NO_PATH.test(p)) fresh.push([p, [at, x === 'A' ? 1 : 0]]); }
  }
  for (const [p, e] of fresh.reverse()) (events.get(p) ?? events.set(p, []).get(p)).push(e);
  fitWrite(file, { head, main, at: all.length - 1, events: Object.fromEntries(events) });
  return seen([...events]);
}
// Reads for one repo at one main, each asked for by the rules and answered in batches: a rule that needs
// what isn't read yet throws MORE, and runs again once everything every rule asked for has been read.
const MORE = Symbol('more');
// git gave no answer: nothing is judged on it, and nothing is kept
const FAILED = Symbol('failed');
const orFail = (v) => { if (v === null || v === undefined) throw FAILED; return v; };
function fitReads(R, main, H, named) {
  const oids = new Map(), digests = new Map(), wantOid = new Map(), wantDig = new Map(), indexes = new Map(), wantIndex = new Set();
  const tree = new Map(), sizes = new Map();
  const subs = new Set();
  for (const l of orFail(R.git(['ls-tree', '-r', '-z', '-l', '--full-tree', main])).split('\0')) {
    const i = l.indexOf('\t'), [, type, oid, size] = l.slice(0, i).split(/ +/), p = l.slice(i + 1);
    if (i < 0 || NO_PATH.test(p)) continue;
    if (type === 'commit') subs.add(oid); // a submodule: there, and read as an empty file
    tree.set(p, oid); sizes.set(p, Number(size) || 0); oids.set(`${main}\0${p}`, { oid, size: Number(size) || 0 });
  }
  const kindOf = (p) => (isMarkdown(p) ? 'md' : /\.html?$/i.test(p) ? 'html' : hasDecls(p) ? 'js' : 'other');
  const family = (p) => (isMarkdown(p) ? 'md' : 'code');
  const alive = new Map();
  // in the C locale: a name is ASCII, and git matches twice as fast
  // git grep says 1 for no match; anything else is a failure
  const grepC = (args) => { const o = spawnSync('git', args, { cwd: R.root, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256e6 }); if (o.error || (o.status !== 0 && o.status !== 1)) throw FAILED; return o.stdout; };
  const S = {
    tree, sizes, subs, family,
    // a shallow clone's oldest commit: what its parent had can't be read
    oldest: shallowOf(R.root) ? H.log[0].sha : null,
    // every path main had at a place in its history, less those it had lost by then
    at: (i) => { if (!alive.has(i)) { const s = new Set(); for (const [p, ev] of H.events) { let on = 0; for (const e of ev) { if (e[0] > i) break; on = e[1]; } if (on) s.add(p); } alive.set(i, s); } return alive.get(i); },
    // { oid } or null for each [commit, path], then each one's digest: { parts: name -> its text's hash, for a name some entry has, else null; n, lines: a file with no parts }
    files: (list) => {
      let more = false;
      const got = list.map(([c, p]) => { const k = `${c}\0${p}`; if (!oids.has(k)) { (wantOid.get(c) ?? wantOid.set(c, new Set()).get(c)).add(p); more = true; } return oids.get(k); });
      if (more) throw MORE;
      return got;
    },
    // with lines, a file's lines too, though it has parts
    digests: (list, lined = false) => {
      const f = S.files(list);
      let more = false;
      const got = f.map((x, i) => { if (!x) return null; const k = `${x.oid}\0${kindOf(list[i][1])}${lined ? '\0lines' : ''}`; if (!digests.has(k)) { wantDig.set(k, [x.oid, list[i][1], x.size ?? 0]); more = true; } return digests.get(k); });
      if (more) throw MORE;
      return got;
    },
    // the files at main that declare each name, of p's family (Markdown, or everything else)
    declared: (ns, p) => {
      const x = indexes.get(family(p));
      if (!x) { wantIndex.add(family(p)); throw MORE; }
      return ns.map((n) => x.get(n) ?? []);
    },
    // whether a file at main has a part: only one with none is compared by its lines
    parted: (f, p) => { const x = indexes.get(family(p)); if (!x) { wantIndex.add(family(p)); throw MORE; } x.files ??= new Set([...x.values()].flat()); return x.files.has(f); },
    // which of these lines a file with no parts holds
    holds: (d, ls) => { if (!d?.lines) return []; d.set ??= new Set(d.lines); return ls.filter((l) => d.set.has(l)); },
    load: () => {
      // every path asked for, at its commit, in one git call
      const specs = [...wantOid].flatMap(([c, ps]) => [...ps].map((p) => [`${c}\0${p}`, `${c}:${p}`]));
      for (const [k] of specs) oids.set(k, null);
      const ask = specs.filter(([, s]) => !NO_PATH.test(s));
      if (ask.length) {
        const b = spawnSync('git', ['cat-file', '--batch-check=%(objecttype) %(objectname) %(objectsize)'], { cwd: R.root, input: `${ask.map(([, s]) => s).join('\n')}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 64e6 });
        if (b.error || b.status !== 0) throw FAILED;
        const o = b.stdout;
        o.split('\n').forEach((l, i) => { const m = /^blob ([0-9a-f]+) (\d+)$/.exec(l); if (m && ask[i]) oids.set(ask[i][0], { oid: m[1], size: Number(m[2]) }); });
      }
      // main had it then, yet no file was named: a submodule. The tree tells it from an object git lacks
      for (const [c, ps] of wantOid) {
        const odd = [...ps].filter((p) => !oids.get(`${c}\0${p}`) && H.pos.has(c) && S.at(H.pos.get(c)).has(p));
        if (odd.length) for (const l of orFail(R.git(['--literal-pathspecs', 'ls-tree', '-z', '--full-tree', c, '--', ...odd])).split('\0')) {
          const [, type, oid, p] = /^\d+ (blob|commit) ([0-9a-f]+)\t([^]*)$/.exec(l) ?? [];
          if (type === 'commit') subs.add(oid);
          if (oid) oids.set(`${c}\0${p}`, { oid, size: 0 });
        }
      }
      wantOid.clear();
      // at most 32 MB of files in one read (sizes known), each kept only as its digest
      for (const [k, [oid]] of wantDig) if (subs.has(oid)) { digests.set(k, { parts: Object.assign(new Map(), { marks: new Set() }), n: 0, lines: [] }); wantDig.delete(k); }
      const queue = [...wantDig];
      wantDig.clear();
      while (queue.length) {
        const part = [];
        for (let sum = 0; queue.length && part.length < 2000 && (!part.length || sum + queue[0][1][2] < 32e6);) { const q = queue.shift(); sum += q[1][2]; part.push(q); }
        const got = orFail(gitBatch([...new Set(part.map(([, [oid]]) => oid))], R.root));
        for (const [k, [oid, p]] of part) {
          const o = got.get(oid);
          if (o?.type !== 'blob') throw FAILED;
          // one byte a character: names in code are ASCII, and the same bytes compare the same
          const text = o.bytes.toString(isMarkdown(p) ? 'utf8' : 'latin1'), parts = partTexts(text, p, named);
          const ls = parts.size && !k.endsWith('\0lines') ? null : text.split('\n').map((l) => l.trim()).filter((l) => l && !(/(?:start|end)\b/.test(l) && partMark(l, p))); // a region mark is no content
          digests.set(k, { parts, n: ls?.length ?? 0, lines: ls });
        }
      }
      for (const fam of wantIndex) {
        const found = new Map();
        const exts = (xs, how) => xs.map((x) => `:(${how})*.${x}`);
        const md = ['md', 'mdx', 'markdown', 'mdown', 'mkd'];
        // one read of the tree: each file's marks, and its declarations or headings
        // (one pattern: git grep takes ten times as long over two)
        const [re, specs] = fam === 'code'
          ? ['^((export[ \t]+(default[ \t]+)?)?(declare[ \t]+)?((async[ \t]+)?function[ \t*]+|((abstract[ \t]+)?class|interface|(const[ \t]+)?enum|type|const|let|var)[ \t]+)[A-Za-z_$][A-Za-z0-9_$]*|[[:space:]]*(/\\*|<!--|#|//|--)[[:space:]]*[A-Za-z0-9_$.-]+[[:space:]]+start[[:space:]]*(\\*/|-->)?[[:space:]]*$)', ['.', ...exts(md, 'exclude,icase')]]
          : ['^(#{1,6}[[:space:]]+.*|[[:space:]]{0,3}(`{3,}|~{3,})|[[:space:]]*(/\\*|<!--)[[:space:]]*[A-Za-z0-9_$.-]+[[:space:]]+start[[:space:]]*(\\*/|-->)[[:space:]]*$)', exts(md, 'icase')];
        // a # line in a code block is no heading (fileParts)
        let inFile = null, fence = null;
        const nameIn = (l, f) => {
          if (f !== inFile) { inFile = f; fence = null; }
          const mark = fam === 'md' ? /^\s{0,3}(`{3,}|~{3,})/.exec(l)?.[1][0] : null;
          if (mark) { fence = fence === null ? mark : fence === mark ? null : fence; return null; }
          const m = /^\s*(?:\/\*|<!--|#|\/\/|--)\s*([A-Za-z0-9_$.-]+)\s+start\s*(?:\*\/|-->)?\s*$/.exec(l);
          if (m && !(fam === 'md' && l.startsWith('#'))) return m[1];
          if (fence) return null;
          return fam === 'md' ? headingSlug(l.replace(/^#+\s+/, '').trimEnd().replace(/#+$/, '').trimEnd()) : hasDecls(f) ? /([A-Za-z_$][\w$]*)$/.exec(l)?.[1] : null;
        };
        for (const l of grepC(['grep', '-a', '-o', '-z', '-E', ...PLAIN_GREP, re, main, '--', ...specs]).split('\n')) {
          const z = l.indexOf('\0');
          if (z < 0) continue;
          const f = l.slice(main.length + 1, z), n = nameIn(l.slice(z + 1), f);
          if (n) (found.get(n) ?? found.set(n, new Set()).get(n)).add(f);
        }
        indexes.set(fam, new Map([...found].map(([n, s]) => [n, [...s].sort()])));
      }
      wantIndex.clear();
    },
  };
  return S;
}
// One entry against main: { state, to, certain, lost, why, went? }. S the reads, H the history, base the
// judged commit's place (-1 before main began, null unreadable), x what else decides it (judgeOne's caller).
function fitOne(S, H, { entry, base, judged, pending, creates, lands, own }, sameLine) {
  const main = H.log.at(-1).sha, last = H.log.length - 1;
  const whole = trimSlash(touchPath(entry)), part = touchPart(entry);
  const say = (state, why, more = {}) => ({ state, to: [], certain: false, short: false, lost: null, why, ...more });
  const fits = (more) => say('fits', 'at main now', more);
  const commit = (i) => H.log[i].sha;
  const events = H.events.get(whole) ?? [];
  // a path an entry can name: one with a # or a glob's characters would be read as something else
  const nameable = (f) => touchPath(f) === f && !hasWild(f);
  // the paths of `now` that weren't there, or didn't hold it, at place i
  const fresh = (files, i, has) => {
    if (i === null) return files;
    const there = files.filter((f) => i >= 0 && S.at(i).has(f));
    const d = there.length ? S.digests(there.map((f) => [commit(i), f])) : [];
    return files.filter((f) => { const k = there.indexOf(f); return k < 0 || !has(d[k]); });
  };
  // where the lost lines of a file with no parts are now: the other such files of its extension that each hold a
  // tenth of them and didn't at place i, when together they hold most. Only lines of 12 characters or more say
  // where they came from. { to, short }: short when some of them are in none of these
  const tookLines = (gone, i, p = whole, ours = (f) => f === p) => {
    const ls = [...new Set(gone)].filter((l) => l.length >= 12), ext = path.extname(p);
    if (!ls.length) return { to: [], short: gone.length > 0, found: 0, of: 0 };
    const least = ls.reduce((s, l) => s + l.length, 0) / 20;
    const big = [...S.tree.keys()].filter((f) => !ours(f) && path.extname(f) === ext && S.sizes.get(f) >= least && !S.parted(f, p));
    const d = S.digests(big.map((f) => [main, f])), some = (x) => S.holds(x, ls).length * 10 >= ls.length;
    const held = fresh(big.filter((f, k) => some(d[k])), i, some).map((f) => [f, S.holds(d[big.indexOf(f)], ls)]).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
    const all = new Set(held.flatMap(([, h]) => h));
    const most = all.size * 2 > ls.length;
    return { to: most ? held.map(([f]) => f) : [], short: !most || all.size < ls.length, found: most ? all.size : 0, of: ls.length };
  };
  const foundIn = ({ to, short }) => ({ to, short });
  // where each of these parts of p went: name -> files that declare it now and didn't at place i
  const wentTo = (ns, p, i) => {
    const by = S.declared(ns, p), went = new Map();
    const near = [...new Set(by.filter((f) => f.length <= FIT_NEAR).flat())].filter((f) => f !== p);
    const there = i === null ? [] : near.filter((f) => i >= 0 && S.at(i).has(f));
    const d = new Map(there.length ? S.digests(there.map((f) => [commit(i), f])).map((x, k) => [there[k], x]) : []);
    ns.forEach((n, k) => { if (by[k].length <= FIT_NEAR) { const fs = by[k].filter((f) => f !== p && !d.get(f)?.parts.has(n)); if (fs.length) went.set(n, fs); } });
    went.short = by.some((f) => f.length > FIT_NEAR); // a name in too many files to say which
    return went;
  };
  const byCount = (went) => { const n = new Map(); for (const fs of went.values()) for (const f of fs) n.set(f, (n.get(f) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([f]) => f); };
  // a file still there: what it lost since place i, or null when it is no split. { lost, split }
  const shrunk = (p, i) => {
    if (i === null || i < 0) return { lost: null };
    const [a, b] = S.files([[commit(i), p], [main, p]]);
    if (!a || !b) return { lost: null };
    if (a.oid === b.oid) return { lost: 0 };
    const two = [[commit(i), p], [main, p]];
    let [was, now] = S.digests(two);
    if (!was || !now) return { lost: null };
    // by its lines when it had no parts, or when its parts were only marks and those are gone
    const byLines = !was.parts.size || (!now.parts.size && [...was.parts.keys()].every((n) => was.parts.marks.has(n)));
    if (byLines && (was.parts.size || now.parts.size)) [was, now] = S.digests(two, true);
    if (!byLines) {
      const gone = [...was.parts.keys()].filter((n) => !now.parts.has(n));
      const lost = gone.length / was.parts.size;
      if (gone.length * 2 <= was.parts.size) return { lost };
      const went = wentTo(gone, p, i);
      return { lost, split: say('split', `${gone.length} of the ${was.parts.size} parts ${p} had are not in it now`, { lost, to: byCount(went), went: Object.fromEntries(went), short: went.short }) };
    }
    const left = new Map();
    for (const l of now.lines ?? []) left.set(l, (left.get(l) ?? 0) + 1);
    const gone = (was.lines ?? []).filter((l) => { const n = left.get(l) ?? 0; if (n) left.set(l, n - 1); return !n; });
    const lost = was.n ? gone.length / was.n : 0;
    if (gone.length * 2 <= was.n) return { lost };
    const took = tookLines(gone, i);
    if (!took.to.length && now.n * 2 >= was.n) return { lost };
    return { lost, split: say('split', took.to.length ? `${gone.length} of the ${was.n} lines ${p} had are not in it now, and most are in another file` : `most of ${p} has gone`, { lost, ...foundIn(took) }) };
  };
  // the lines that files of a folder or a glob held at place i and it doesn't now: gone, a list a file. took:
  // other files of it that may have taken them, by the lines they gained; a new file may have too
  const lined = (fs, sha) => S.digests(fs.map((f) => [sha, f]), true);
  const unlined = (moved, i, took = []) => {
    const old = lined(moved, commit(i)), left = new Map();
    const present = [...lined(moved.filter((f) => S.tree.has(f)), main), ...lined(now.filter((f) => !S.at(i).has(f)), main)];
    for (const x of present) for (const l of x?.lines ?? []) left.set(l, (left.get(l) ?? 0) + 1);
    const then = lined(took, commit(i));
    lined(took, main).forEach((x, k) => {
      const had = new Map();
      for (const l of then[k]?.lines ?? []) had.set(l, (had.get(l) ?? 0) + 1);
      for (const l of x?.lines ?? []) { const h = had.get(l) ?? 0; if (h) had.set(l, h - 1); else left.set(l, (left.get(l) ?? 0) + 1); }
    });
    return { old, present, gone: old.map((x) => (x?.lines ?? []).filter((l) => { const k = left.get(l) ?? 0; if (k) left.set(l, k - 1); return !k; })) };
  };
  // a folder or a glob that had no parts at place i, or only marks and has none now: what it lost by its lines, all
  // its files taken together: null when that is no split, undefined when it is its parts that say. was its files
  // then, moved those that changed, d what they held
  const thinned = (was, moved, d, i) => {
    const names = d.flatMap((x) => (x ? [...x.parts.keys()].map((k) => x.parts.marks.has(k)) : []));
    if (names.includes(false) || (names.length && now.some((f) => S.parted(f, f)))) return undefined;
    const count = (xs) => xs.reduce((s, x) => s + (x?.n ?? 0), 0);
    const { old, present, gone } = unlined(moved, i), lines = gone.flat().length;
    if (lines * 2 <= count(old)) return null;
    const same = lined(was.filter((f) => !moved.includes(f)), main);
    if (same.some((x) => x?.parts.size)) return null; // it had a part, and that is still there
    const kept = count(same), all = count(old) + kept;
    if (lines * 2 <= all) return null;
    // looked for by extension, as one file's are
    const byExt = new Map();
    moved.forEach((f, k) => { const e = path.extname(f); (byExt.get(e) ?? byExt.set(e, { f, ls: [] }).get(e)).ls.push(...gone[k]); });
    const took = [...byExt.values()].filter((g) => g.ls.length).map((g) => tookLines(g.ls, i, g.f, inIt));
    const found = took.reduce((s, x) => s + x.found, 0) * 2 > took.reduce((s, x) => s + x.of, 0);
    if (!found && (count(present) + kept) * 2 >= all) return null;
    const to = found ? took.flatMap((x) => x.to) : [];
    return say('split', found ? `${lines} of the ${all} lines in ${entry} are not in it now, and most are in other files` : `most of ${entry} has gone`, { lost: lines / all, to, short: !found || took.some((x) => x.short) });
  };

  // a folder or a glob: an entry with a part names one file, whatever its path looks like
  const wild = !part && hasWild(whole), root = whole === '' || whole === '.';
  const inIt = (f) => root || (wild ? pathMatches(whole, f) : f.startsWith(`${whole}/`));
  const now = part ? [] : wild || root || !S.tree.has(whole) ? [...S.tree.keys()].filter(inIt) : [];
  // a name may be a file at one time and a folder at another: what it is now counts, and when it is neither, both do
  const asFile = !now.length, asFolder = !part && (now.length > 0 || !S.tree.has(whole));
  const isAt = (i) => (asFile && S.at(i).has(whole)) || (asFolder && [...S.at(i)].some(inIt));
  // the place it is judged from: the entry's own; when it wasn't there then, the landing that first made it since
  const made = (i) => { let first = null; for (const [p, ev] of asFolder ? H.events : [[whole, events]]) if (p === whole ? asFile : inIt(p)) { const e = ev.find((x) => x[1] && x[0] > i); if (e && (first === null || e[0] < first)) first = e[0]; } return first; };
  const at = base === null || (base >= 0 && isAt(base)) ? base : made(base) ?? base;
  if (now.length) {
    let lost = null; // the share of what it held that has left it, by its parts, else by the lines of files without any
    const were = at !== null && at >= 0 ? [...S.at(at)].filter(inIt) : [];
    if (were.length) {
      const had = S.files(were.map((f) => [commit(at), f]));
      const moved = were.map((f, i) => [f, had[i]?.oid]).filter(([f, oid]) => oid && S.tree.get(f) !== oid);
      const d = S.digests(moved.flatMap(([f]) => [[commit(at), f]])), n = S.digests(moved.map(([f]) => [main, f]).filter(([, f]) => S.tree.has(f)));
      const fromLines = moved.length ? thinned(were, moved.map(([f]) => f), d, at) : undefined;
      if (fromLines) return fromLines;
      const still = new Set(n.flatMap((x) => (x ? [...x.parts.keys()] : [])));
      const left = () => d.flatMap((x, i) => (x ? [...x.parts.keys()].filter((k) => !still.has(k)).map((k) => [k, moved[i][0]]) : []));
      const changed = d.reduce((s, x) => s + (x?.parts.size ?? 0), 0);
      let gone = fromLines === null ? [] : left();
      // a part that moved to a file new to the claim is still in it (read only when it could matter)
      if (gone.length * 2 > changed) {
        for (const x of S.digests(now.filter((f) => !S.at(at).has(f)).map((f) => [main, f]))) for (const k of x?.parts.keys() ?? []) still.add(k);
        gone = left();
      }
      if (gone.length * 2 > changed) {
        const kept = were.filter((f, i) => S.tree.get(f) === had[i]?.oid);
        const all = changed + S.digests(kept.map((f) => [main, f])).reduce((s, x) => s + (x?.parts.size ?? 0), 0);
        if (gone.length * 2 > all) {
          const went = new Map();
          let short = false;
          for (const fam of ['md', 'code']) { const g = gone.filter(([, f]) => S.family(f) === fam); if (!g.length) continue; const w = wentTo([...new Set(g.map(([k]) => k))], g[0][1], at); short ||= w.short; for (const [k, v] of w) went.set(k, v.filter((f) => !inIt(f))); }
          return say('split', `${gone.length} of the ${all} parts in ${entry} are not in it now`, { lost: gone.length / all, to: byCount(went), went: Object.fromEntries(went), short });
        }
      }
      // each name as often as its files held it: one that left is gone though another file here has one of that name
      const held = new Map(), sum = (xs, by) => xs.reduce((s, x) => s + (x ? by(x) : 0), 0);
      const tally = (xs, by) => { for (const x of xs) for (const k of x?.parts.keys() ?? []) held.set(k, (held.get(k) ?? 0) + by); };
      const less = () => [...held.values()].reduce((s, k) => s + Math.max(k, 0), 0);
      if (fromLines === undefined) { tally(d, 1); tally(n, -1); }
      if (less()) tally(S.digests(now.filter((f) => !S.at(at).has(f)).map((f) => [main, f])), -1);
      const names = moved.map(([f]) => f), same = were.filter((f) => !names.includes(f));
      const bare = fromLines === null ? names : names.filter((f, i) => !d[i]?.parts.size);
      const lines = !less() && bare.length ? unlined(bare, at, names.filter((f) => !bare.includes(f) && S.tree.has(f))) : null, linesGone = lines ? lines.gone.flat().length : 0;
      if (less()) lost = less() / (changed + sum(S.digests(same.map((f) => [main, f])), (x) => x.parts.size));
      else if (linesGone) {
        // of the unchanged files, those that count by lines too: with no parts, or only marks where marks don't count
        const kept = S.digests(same.map((f) => [main, f])), byLines = same.filter((f, i) => [...kept[i]?.parts.keys() ?? []].every((k) => fromLines === null && kept[i].parts.marks.has(k)));
        lost = linesGone / (sum(lines.old, (x) => x.n) + sum(lined(byLines, main), (x) => x.n));
      }
    }
    if (own || judged) return fits({ lost });
    const dir = root ? '' : wild ? staticPrefix(whole).replace(/[^/]*$/, '') : `${whole}/`;
    const under = [...S.tree.keys()].filter((f) => f.startsWith(dir)), direct = under.filter((f) => !f.slice(dir.length).includes('/'));
    const every = (fs) => fs.length > 1 && fs.every(inIt);
    if (every(under) || (wild && every(direct))) return say('wide', `${wild ? 'a glob matching every file of a folder' : 'a folder'} (${now.length} files), not judged since it was written`, { lost });
    return fits({ lost });
  }

  const atMain = S.tree.has(whole);
  if (own) return atMain || [...S.tree.keys()].some(inIt) ? fits() : say('new', 'the ticket\'s own folder');
  // was the path there at the judged commit, or made since
  const had = at !== null && at >= 0 && isAt(at);
  const deleted = events.some((e) => !e[1]) || (!part && [...H.events.keys()].some(inIt));
  // a file main lost: null while it was never there, or was judged since it went
  const goneFile = () => (!deleted || (judged && base !== null && !had) ? null : { had });

  if (!part) {
    if (atMain) {
      const s = shrunk(whole, at);
      return s.split ?? fits({ lost: s.lost });
    }
    if (base === null) return say('unclear', 'not at main now, and the commit it was judged at can\'t be read');
    if (!goneFile()) return say('new', 'not at main yet');
    if (!had) return say('gone', 'main deleted it before this entry was written');
    const files = [...S.at(at)].filter(inIt);
    if (!S.at(at).has(whole)) {
      // a folder or a glob: where each of its files, or what they held, is now
      const were = S.files(files.map((f) => [commit(at), f])), d = S.digests(files.map((f) => [commit(at), f]));
      const to = new Set();
      let short = false;
      files.forEach((f, i) => {
        const same = were[i] ? [...S.tree].filter(([g, oid]) => oid === were[i].oid && !S.at(at).has(g)).map(([g]) => g) : [];
        if (same.length || !d[i]) { for (const g of same) to.add(g); return; }
        const went = d[i].parts.size ? wentTo([...d[i].parts.keys()], f, at) : null, took = went ? { to: byCount(went), short: went.short } : tookLines(d[i].lines ?? [], at, f);
        for (const g of took.to) to.add(g);
        short ||= took.short;
      });
      return to.size ? say('unclear', 'it has left main, and some of what it held is elsewhere', { to: [...to].sort(), short }) : say('gone', 'it has left main, and what it held is nowhere it could be told', { short });
    }
    const [was] = S.files([[commit(at), whole]]);
    if (!was) throw FAILED;
    const [d] = S.digests([[commit(at), whole]]);
    const same = d?.n || d?.parts.size || S.subs.has(was.oid) ? [...S.tree].filter(([, oid]) => oid === was.oid).map(([f]) => f) : [];
    const freshSame = same.filter((f) => !S.at(at).has(f));
    const lone = same.length === 1 && freshSame.length === 1;
    if (lone && sameLine(whole, same[0]) && nameable(same[0])) return say('moved', `its content is now ${same[0]}, unchanged`, { to: same, certain: true });
    const went = d.parts.size ? wentTo([...d.parts.keys()], whole, at) : null, where = went ? { went: Object.fromEntries(went) } : {};
    if (freshSame.length) return say('unclear', !lone ? 'its content is in more than one file' : sameLine(whole, same[0]) ? 'its content is in a file whose path no entry can name' : 'its content is in another component\'s line', { to: freshSame, ...where });
    if (same.length) return say('unclear', 'it has left main, and a file that already had the same content is still there', { to: same, ...where });
    const took = went ? { to: byCount(went), short: went.short } : foundIn(tookLines(d.lines ?? [], at));
    return took.to.length ? say('unclear', 'it has left main, and some of what it held is elsewhere', { ...took, ...where }) : say('gone', 'it has left main, and what it held is nowhere it could be told', { short: took.short });
  }

  const name = part.name, named = (f) => `${f}#${name}`;
  const [d] = atMain ? S.digests([[main, whole]]) : [null];
  const isThere = !!d?.parts.has(name);
  if (part.added) {
    const by = lands.length ? S.digests(lands.flatMap((c) => [[`${c}^1`, whole], [c, whole]])) : [];
    const put = lands.filter((c, i) => by[2 * i + 1]?.parts.has(name) && !by[2 * i]?.parts.has(name)), landed = put.length > 0;
    if (isThere && landed && put.every((c) => c === S.oldest)) return say('unclear', 'main has it already, and whether a ticket this one depends on added it is further back than this clone goes', { to: [named(whole)] });
    if (isThere) return landed ? say('added', 'a ticket this one depends on added it', { to: [named(whole)], certain: true }) : say('unclear', 'main has it already, and no ticket this one depends on added it', { to: [named(whole)] });
    if (landed && !(judged && !lands.some((c) => (H.pos.get(c) ?? -1) > base))) return say('unclear', 'a ticket this one depends on added it, and it has left its file since', { to: fresh(S.declared([name], whole)[0].filter((f) => f !== whole), at, (x) => x?.parts.has(name)).map(named) });
    if (atMain) {
      const s = shrunk(whole, at);
      return s.split ?? say('new', 'not in its file at main yet', { lost: s.lost });
    }
    if (base === null) return say('unclear', 'its file is not at main now, and the commit it was judged at can\'t be read');
    if (!goneFile()) return say('new', 'its file is not at main yet');
    const was = had ? S.digests([[commit(at), whole]])[0] : null;
    const went = was?.parts.size ? wentTo([...was.parts.keys()], whole, at) : null;
    return say('unclear', 'the file it was to be added to has left main', went ? { to: byCount(went), short: went.short } : was ? foundIn(tookLines(was.lines ?? [], at)) : {});
  }
  if (isThere) return fits();
  if (pending || (!atMain && creates && !goneFile())) return say('new', 'a ticket this one depends on adds it');
  if (base === null) return say('unclear', 'not at main now, and the commit it was judged at can\'t be read');
  const was = had ? S.digests([[commit(at), whole]])[0] : null;
  const there = was?.parts.has(name);
  const by = S.declared([name], whole)[0].filter((f) => f !== whole);
  const cand = fresh(by, at, (x) => x?.parts.has(name));
  if (there && by.length === 1 && cand.length === 1) {
    const [n] = S.digests([[main, by[0]]]);
    if (n?.parts.get(name) && n.parts.get(name) === was.parts.get(name)) {
      const ours = sameLine(whole, by[0]);
      if (ours && nameable(by[0])) return say('moved', `now in ${by[0]}, its text unchanged`, { to: [named(by[0])], certain: true });
      return say('unclear', ours ? `now in ${by[0]}, a path no entry can name` : `now in ${by[0]}, which is in another component's line`, { to: [named(by[0])] });
    }
    return say('unclear', `${by[0]} has a ${name} now, with other text`, { to: [named(by[0])] });
  }
  if (cand.length) return say('unclear', cand.length > 1 || by.length > 1 ? `${name} is in more than one file now` : `${cand[0]} has a ${name} now, and it wasn't in ${whole} when this was judged`, { to: cand.map(named) });
  if (there && by.length && by.length <= FIT_NEAR) return say('unclear', `it has left ${whole}, and another file that had one still does`, { to: by.map(named) });
  return say('gone', there ? 'it has left main' : 'neither its file nor a ticket this one depends on has it', { short: by.length > FIT_NEAR });
}
// The commit of a repo's main at a time: its last first-parent commit then, 'start' before the first, null
// when it can't be read (no main, or a time before a shallow clone's first commit).
const fitLog = (name) => { if (!repoReadable(name)) return null; const R = repo(name), ref = R.mainRef(), main = ref ? R.resolveCommit(ref) : null, log = main ? R.mainLog() : []; return main && log[0]?.sha === main ? { R, main, log } : null; };
const placeAt = (M, iso) => { const ms = Date.parse(iso); return !M || !Number.isFinite(ms) ? null : M.log.find((c) => c.at <= ms)?.sha ?? (shallowOf(M.R.root) ? null : 'start'); };
export const mainShaAt = (name, iso) => placeAt(fitLog(name), iso);
// Names (touches entries, or a document's paths and parts) against a repo's main, each from its own commit:
// asks [{ name, at, judged, ticket }] -> a row each, in their order. at: a commit of main, 'start' or null
// (mainShaAt); judged: someone said it was right at that commit; ticket: whose dependencies count, if any.
// main: an earlier commit of main to compare with. A repo git can't read gives fits with a warning.
export const fitNames = (name, asks, { main = null } = {}) => judgeNames(fitLog(name), name, asks, main);
function judgeNames(M, name, asks, then = null) {
  const blind = (warning) => asks.map((a) => ({ entry: a.name, state: 'fits', at: a.at ?? null, to: [], certain: false, short: false, lost: null, why: 'not judged', warning }));
  if (!M) return blind(`repo ${name} or its main can't be read, so nothing is judged`);
  const { R } = M, cut = then === null ? 0 : M.log.findIndex((c) => c.sha === then);
  if (cut < 0) return blind(`${then} is not a commit of ${name}'s main, so nothing is judged`);
  const log = cut ? M.log.slice(cut) : M.log, main = log[0].sha;
  const s = committedComponents(), comps = linesDeclared(s) ? componentsOn(s, name) : null;
  const L = comps && compileLines(comps, R.devteamLine());
  const sameLine = (a, b) => { if (!L) return true; const x = ownersIn(a, L), y = ownersIn(b, L); return x.length > 0 && x.join('\0') === y.join('\0'); };
  const head = [FIT_CACHE, R.commonDir, shallowOf(R.root), main, comps && sha256(JSON.stringify([comps, R.devteamLine()]))];
  // only main as it is now is kept on disk
  const file = cut ? null : fitFile(R, 'states'), kept = JSON.stringify(head), slot = `${name}\0${cut ? main : ''}`;
  if (fitMemo.get(slot)?.kept !== kept) fitMemo.set(slot, { kept, rows: new Map(Object.entries((file && fitRead(file, head)?.rows) ?? {})) });
  const rows = fitMemo.get(slot).rows;
  const ts = tickets();
  // a ticket's dependencies, direct and not, worked out for the few that need them
  const deeps = new Map(), deep = (t) => { if (!deeps.has(t.id)) { const s = new Set(), go = [...t.depends_on ?? []]; while (go.length) { const d = go.pop(); if (!s.has(d)) { s.add(d); go.push(...ts.get(d)?.depends_on ?? []); } } deeps.set(t.id, s); } return deeps.get(t.id); };
  // the active tickets that name each asked part's file, or a part of it
  const claimants = new Map(asks.filter((a) => a.ticket && touchPart(a.name)).map((a) => [trimSlash(touchPath(a.name)), []]));
  if (claimants.size) for (const o of ts.values()) if (isActive(o)) for (const p of new Set((o.touches ?? []).map(touchPath))) (claimants.get(p) ?? claimants.get(trimSlash(p)))?.push(o);
  const pos = new Map(log.map((c, i) => [c.sha, log.length - 1 - i]));
  // where a ticket landed, by this main
  const landing = (id) => { const c = landedSha(id); return c && (!cut || pos.has(c)) ? c : null; };
  const asked = asks.map(({ name: entry, at = null, judged = false, ticket: t = null }) => {
    const p = trimSlash(touchPath(entry)), x = touchPart(entry);
    const base = at === 'start' ? -1 : pos.get(at) ?? null;
    // the dependencies that add this part, or claim its file whole; landedSha last, since it asks git
    const says = (o, f) => o.touches.some((e) => trimSlash(touchPath(e)) === p && f(touchPart(e)));
    const adds = (y) => !!y?.added && y.name === x.name, near = t && x ? (claimants.get(p) ?? []).filter((o) => says(o, (y) => !y || adds(y)) && deep(t).has(o.id) && repoOfTicketLink(o) === name) : [];
    const waits = x && !x.added ? near.filter((o) => !landing(o.id)) : [];
    const q = {
      entry, base, judged: !!judged,
      pending: waits.some((o) => says(o, adds)),
      creates: waits.some((o) => says(o, (y) => !y)),
      // the landings of the dependencies that claimed this part: the direct ones by any entry that covers it,
      // the deeper ones by its name
      lands: t && x?.added ? [...new Set([
        ...(t.depends_on ?? []).filter((d) => ts.has(d) && repoOfTicketLink(ts.get(d)) === name && (ts.get(d).touches ?? []).some((e) => (!touchPart(e) || adds(touchPart(e))) && pathMatches(touchPath(e), p))),
        ...near.filter((o) => says(o, adds)).map((o) => o.id),
      ].map(landing).filter(Boolean))].sort() : [],
      own: !!t && [projectRel, R.projectRel].some((r) => r && `${p}/`.startsWith(`${r}/tickets/${t.id}/`)),
    };
    return { q, at: base === null ? null : at, k: JSON.stringify([entry, base === null ? null : at, +q.judged, +q.pending, +q.creates, +q.own, q.lands]) };
  });
  const todo = new Map(asked.filter((a) => !rows.has(a.k)).map((a) => [a.k, a.q]));
  if (todo.size) try {
    const H = fitHistory(M, log);
    const S = fitReads(R, main, H, new Set([...todo.values()].map((q) => touchPart(q.entry)?.name).filter(Boolean)));
    const got = new Map();
    while (todo.size) {
      for (const [k, q] of todo) try { got.set(k, fitOne(S, H, q, sameLine)); todo.delete(k); } catch (e) { if (e !== MORE) throw e; }
      if (todo.size) S.load();
    }
    for (const [k, v] of got) rows.set(k, v);
    // another process may have kept some of this main's since
    if (file) fitWrite(file, { head, rows: { ...fitRead(file, head)?.rows, ...Object.fromEntries(rows) } });
  } catch (e) {
    if (e !== FAILED) throw e;
    return blind(`git couldn't read all of ${name}, so nothing is judged`);
  }
  return asked.map((a) => ({ ...rows.get(a.k), entry: a.q.entry, at: a.at, warning: null }));
}
// Every entry of these tickets against main now: Map id -> a row each, in the order of touches. One given as it
// stood at an earlier line (touchLines) is under its line instead.
export function claimFits(list) {
  const under = (t) => t.line ?? t.id, res = new Map(list.map((t) => [under(t), []])), byRepo = new Map();
  for (const t of list) { const n = repoOfTicketLink(t); (byRepo.get(n) ?? byRepo.set(n, []).get(n)).push(t); }
  for (const [name, mine] of byRepo) {
    const M = fitLog(name), pos = new Map((M?.log ?? []).map((c, i) => [c.sha, -i])), asks = [], places = new Map(), same = new Map(), of = [];
    for (const t of mine) {
      const spans = entrySpans(t);
      for (const e of t.touches ?? []) {
        const { since, judged } = spans.get(e);
        if (!places.has(since)) places.set(since, placeAt(M, since));
        const was = places.get(since);
        // the later of the two; a judgement that can't be read leaves nothing to compare with
        const at = judged === null ? was : !pos.has(judged) ? null : was === null || was === 'start' || pos.get(judged) > pos.get(was) ? judged : was;
        // an entry that stood at many lines is asked once
        const k = JSON.stringify([t.id, e, at, judged !== null]);
        if (!same.has(k)) same.set(k, asks.push({ name: e, at, judged: judged !== null, ticket: t }) - 1);
        of.push([t, same.get(k)]);
      }
    }
    const rows = judgeNames(M, name, asks);
    for (const [t, i] of of) res.get(under(t)).push({ ...rows[i] });
  }
  return res;
}
export const claimFit = (t) => claimFits([t]).get(t.id);
// The open tickets' claims against main (claim-fit@1), for waitsOf, once per read of the log: Map ticket id ->
// its rows, each { ...row, unsure, since }. unsure: some of what the entry held may be where the row doesn't say.
// since, on a row that doesn't fit (stale-path's five states), is when it stopped fitting: the landing that did
// it, found by halving main since its judged commit; or the line that wrote (or judged) it, when it didn't fit
// then either. A part that a dependency was to add stopped fitting no earlier than when that came to an end.
// null when git can't say. What is found is kept in run/cache/claim-fit/ while the entry stays unfit.
// The Map has the rows of earlier lines too, under the line (touchLines).
export function openFits() {
  // When a part a ticket claims was last no longer to come, ms; 0 for never. It is to come, as judgeNames has it,
  // while a dependency still to land, direct or not, adds it or is to make its file. Asked again as the log and
  // main stood after each change that can matter, from the last back. H: main's makings and losses of paths.
  const offAt = ({ t, row, judged, start }, name, H, timeOf) => {
    const part = touchPart(row.entry), p = trimSlash(touchPath(row.entry)), ts = tickets();
    if (!part || part.added) return 0;
    const sets = new Map(), lines = (id, key) => { // the lines that set a field of a ticket, oldest first
      if (!sets.has(id)) { const x = ts.get(id), by = { depends_on: [], touches: [], superseded_by: [] }; sets.set(id, by); if (x) for (const u of [{ ...ticketMade(x), at: x.created_at }, ...(x.updates ?? [])]) for (const k of Object.keys(by)) if (u[k] !== undefined) by[k].push([Date.parse(u.at), u[k]]); }
      return sets.get(id)[key];
    };
    const then = (id, key, when) => lines(id, key).findLast(([at]) => at <= when)?.[1];
    const names = (touches, whole) => (touches ?? []).some((e) => { const y = touchPart(e); return trimSlash(touchPath(e)) === p && (y ? y.added && y.name === part.name : whole); });
    const ever = new Set([t.id]);
    for (const id of ever) for (const [, ds] of lines(id, 'depends_on')) for (const d of ds ?? []) ever.add(d);
    const givers = [...ever].filter((id) => id !== t.id && ts.has(id) && repoOfTicketLink(ts.get(id)) === name && lines(id, 'touches').some(([, v]) => names(v, true)));
    if (!givers.length) return 0;
    const over = new Map(givers.map((id) => [id, (mergedAt(id) === null && closedElsewhereAt(id) !== null ? null : timeOf(landedSha(id))) ?? freedAt(id) ?? Infinity]));
    // the file at main: was it there, and had main lost it, by claim-fit@1's own words (goneFile)
    const events = (H.events.get(p) ?? []).map(([i, made]) => ({ i, made, at: timeOf(i) })), there = (es) => !!es.at(-1)?.made;
    const again = judged && !there(events.filter((e) => e.i <= start));
    const toMake = (when) => { const es = events.filter((e) => e.at <= when); return !there(es) && (again || es.every((e) => e.made)); };
    const coming = (when) => {
      const under = new Set([t.id]), whole = toMake(when);
      for (const id of under) for (const d of then(id, 'depends_on', when) ?? []) under.add(d);
      return givers.some((id) => under.has(id) && over.get(id) > when && !then(id, 'superseded_by', when) && names(then(id, 'touches', when), whole));
    };
    const times = [...new Set([
      ...[...ever].flatMap((id) => lines(id, 'depends_on').map(([at]) => at)), ...events.map((e) => e.at),
      ...givers.flatMap((id) => [...lines(id, 'touches'), ...lines(id, 'superseded_by')].map(([at]) => at)), ...over.values(),
    ].filter(Number.isFinite))].sort((a, b) => b - a);
    let after = null; // the change after this one, when nothing was to come by then
    for (const when of times) { if (!coming(when)) after = when; else return after ?? 0; }
    return 0;
  };
  return memo('open-fits', () => {
    const open = [...tickets().values()].filter((t) => isActive(t) && !landedSha(t.id));
    // with them, as they stood at each line, those that an edge joins and that once claimed a file both, though their
    // claims don't overlap as written now: a stale-edge's since asks about them, and one judging reads the repo once
    const ever = new Map(), paths = (t) => ever.get(t.id) ?? ever.set(t.id, [...new Set(touchLines(t).flatMap((l) => l.touches.map(touchPath)))]).get(t.id);
    const shared = (a, b) => paths(a).some((p) => paths(b).some((q) => globsOverlap(p, q)));
    const meet = (a, b, name) => (a.touches ?? []).some((e) => (b.touches ?? []).some((f) => touchesOverlap(e, f, name)));
    const byId = new Map(open.map((t) => [t.id, t])), ends = new Set();
    for (const t of open) for (const d of t.depends_on ?? []) { const x = byId.get(d); if (x && !t.depends_why?.[d] && repoOfTicketLink(x) === repoOfTicketLink(t) && shared(t, x) && !meet(t, x, repoOfTicketLink(t))) ends.add(t).add(x); }
    const fits = claimFits([...open, ...[...ends].flatMap((t) => touchLines(t).map((l) => l.as))]), byRepo = new Map();
    for (const t of open) for (const row of fits.get(t.id)) {
      row.unsure = !!row.warning || row.short || (row.lost > 0 && !row.to.length);
      if (row.warning) continue;
      const wrote = entryWrittenAt(t, row.entry), j = judgements(t).get(judgeKey(row.entry)), judged = !!j && j.when >= wrote;
      const x = { t, row, judged, wrote: judged ? j.when : wrote, key: JSON.stringify([t.id, row.entry, row.at, judged]) };
      const name = repoOfTicketLink(t);
      (byRepo.get(name) ?? byRepo.set(name, []).get(name)).push(x);
    }
    for (const [name, all] of byRepo) {
      const xs = all.filter((x) => STALE_STATES.includes(x.row.state));
      const R = repo(name), log = R.mainLog(), place = new Map(log.map((c, i) => [c.sha, log.length - 1 - i])), at = (i) => log[log.length - 1 - i];
      const file = path.join(runDir, 'cache', 'claim-fit', `${slug(R.name)}-since.json`), head = [1, R.commonDir];
      let was = {}, seen = null, fitted = [];
      try { const o = readJson(file); if (JSON.stringify(o.head) === JSON.stringify(head) && isObj(o.found) && Array.isArray(o.fitted)) { was = o.found; seen = o.main; fitted = o.fitted; } } catch {}
      const main = log[0]?.sha, last = log.length - 1, fit = new Set(fitted);
      let H = null;
      // found: { landing }, 'line', or how far the search got: { fit, unfit }, the commits either side
      // (null: not known yet). One that a read of an earlier main found fitting is searched from there
      for (const x of xs) {
        const v = was[x.key];
        x.found = v === 'line' || (isObj(v) && place.has(v.landing)) ? v : null;
        x.start = x.row.at === 'start' ? -1 : place.get(x.row.at);
        x.lo = Math.max(x.start, (isObj(v) ? place.get(v.fit) : fit.has(x.key) ? place.get(seen) : null) ?? -1);
        // it fitted at lo, asked with the log as it is now: not just taken to have, when judged or when last read
        x.known = isObj(v) && place.has(v.fit) || x.lo < 0;
        x.base = x.lo;
        x.hi = (isObj(v) ? place.get(v.unfit) : null) ?? last;
        if (x.hi < x.lo) x.hi = last;
      }
      const todo = xs.filter((x) => !x.found && x.start !== undefined);
      if (todo.length) {
        const from = Math.min(...todo.map((x) => x.lo));
        // each landing's paths, one read for them all: where a break most likely is, so what to ask about first
        const said = R.git(['-c', 'log.showRoot=true', '-c', 'log.showSignature=false', 'log', '--first-parent', '-m', '--no-renames', '--name-only', '-z', '--format=%x01%H', from < 0 ? main : `${at(from).sha}..${main}`]);
        const landings = (said ?? '').split('\x01').slice(1).map((c) => { const [sha, ...fs] = c.split('\0'); return [place.get(sha.trim()), fs.map((f) => f.replace(/^\n/, '')).filter(Boolean)]; }).reverse();
        for (const x of todo) {
          const p = trimSlash(touchPath(x.row.entry));
          const on = (f) => f === p || (!touchPart(x.row.entry) && (p === '' || p === '.' || f.startsWith(`${p}/`) || (hasWild(p) && pathMatches(p, f))));
          x.path = landings.filter(([, fs]) => fs.some(on)).map(([i]) => i);
          if (said === null) x.hi = null;
        }
        // of the commits a..b, the one whose place in main has most factors of two: entries one landing broke
        // then ask about the same commits, and a comparison with a commit is what costs
        const round = (a, b) => { let step = 1; while (Math.ceil(a / (step * 2)) * step * 2 <= b) step *= 2; return Math.ceil(a / step) * step; };
        // fit at lo, unfit at hi: the commit to ask about next, null when it is known which landing did it
        const next = (x) => {
          if (x.hi === null || x.line) return null;
          const on = x.path.filter((i) => i > x.lo && i < x.hi);
          if (on.length) return on.length === 1 ? on[0] : round(on[0], x.hi - 1);
          // a landing on its path is likely the one, so the commit before it settles that; one off its path can
          // have done it too, such as another file taking lines this one had lost
          if (x.hi - x.lo > 1) return x.path.includes(x.hi) ? x.hi - 1 : round(x.lo + 1, x.hi - 1);
          return x.known ? null : x.base; // was it unfit there already?
        };
        // the commit most of them ask about first, and no more than FIT_PROBES a read: the next goes on from here
        for (let n = 0; n < FIT_PROBES; n++) {
          const by = new Map();
          for (const x of todo) { const i = next(x); if (i !== null) (by.get(i) ?? by.set(i, []).get(i)).push(x); }
          const most = [...by].sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0];
          if (!most) break;
          const [i, ys] = most;
          const rows = fitNames(name, ys.map((x) => ({ name: x.row.entry, at: x.row.at, judged: x.judged, ticket: x.t })), { main: at(i).sha });
          ys.forEach((x, k) => {
            const unfit = STALE_STATES.includes(rows[k].state);
            if (rows[k].warning) x.hi = null;
            else if (i === x.base && !x.known) { x.known = true; x.line = unfit; }
            else if (unfit) x.hi = i;
            else { x.lo = i; x.known = true; }
          });
        }
        for (const x of todo) {
          if (x.hi === null) continue;
          x.found = next(x) !== null ? { fit: x.known && x.lo >= 0 ? at(x.lo).sha : null, unfit: at(x.hi).sha } : !x.line ? { landing: at(x.hi).sha } : x.base > x.start ? { landing: at(x.base).sha } : 'line';
        }
      }
      const found = Object.fromEntries(xs.filter((x) => x.found).map((x) => [x.key, x.found])), now = all.filter((x) => !xs.includes(x)).map((x) => x.key).sort();
      if (main && (seen !== main || JSON.stringify([found, now]) !== JSON.stringify([was, fitted])) && process.env.DEVTEAM_ROLE !== 'operator') try { writeJsonAtomic(file, { head, main, found, fitted: now }); } catch {}
      for (const x of xs) {
        const v = x.found, landing = isObj(v) ? v.landing ?? v.unfit : null; // not found yet: the earliest landing known to have it unfit
        if (!v) continue;
        try {
          const off = offAt(x, name, H ??= fitHistory(fitLog(name), log), (c) => at(typeof c === 'number' ? c : place.get(c))?.at);
          x.row.since = Math.max(landing ? at(place.get(landing)).at : Date.parse(x.wrote), off);
        } catch (e) { if (e !== FAILED) throw e; }
      }
    }
    return fits;
  });
}
// The states of claim-fit@1 that make a stale-path wait; wide makes a wide-claim, and fits and new none.
const FIT_PROBES = 16; // the commits one read compares with to find when entries stopped fitting
export const STALE_STATES = ['added', 'moved', 'split', 'unclear', 'gone'];
// A ticket's touches line by line, oldest first, from the lines that counted: [{ at, touches, as, fits }]. as: the
// ticket as it stood at that line; fits(): its entries' rows against main now.
export function touchLines(t) {
  const ups = t.updates ?? [], first = { at: t.created_at, touches: ticketMade(t)?.touches ?? t.touches ?? [] };
  return [first, ...ups].flatMap((u, n) => {
    if (!Array.isArray(u.touches)) return [];
    const as = { ...t, touches: u.touches, updates: ups.slice(0, n), line: `${t.id} ${n}` };
    return [{ at: new Date(u.at).toISOString(), touches: u.touches, as, fits: () => openFits().get(as.line) ?? claimFits([as]).get(as.line) }];
  });
}
// The line at which an entry's present unbroken run in touches began.
export function entryWrittenAt(t, entry) {
  let at = null;
  for (const l of touchLines(t)) at = l.touches.includes(entry) ? at ?? l.at : null;
  return at ?? new Date(t.created_at).toISOString();
}
// A ticket's entries, and where they went: every place for one that is built (all), else where the kit will rewrite it to
export const claimPlaces = (x, all, line = null) => [...((line ?? x).touches ?? []), ...(line ? line.fits() : openFits().get(x.id) ?? []).flatMap((r) => (all || r.certain ? r.to : []))];
// When two tickets that shared a file as their edge was added (by path) came to share none: the last line after
// which their code, where main has it now (claimPlaces), no longer met; the edge's own when it never did. null when
// they shared no file then
export function apartSince(t, x, edge, held) {
  const mine = touchLines(t), theirs = touchLines(x), rn = repoOfTicketLink(t);
  const then = (ls, at) => ls.filter((l) => l.at <= at).at(-1) ?? ls[0];
  if (!then(mine, edge).touches.some((a) => then(theirs, edge).touches.some((b) => globsOverlap(touchPath(a), touchPath(b))))) return null;
  const met = (at) => { const a = then(mine, at), b = claimPlaces(x, held, then(theirs, at)); return claimPlaces(t, false, a).some((m) => b.some((y) => touchesOverlap(m, y, rn))); };
  let on = met(edge), last = edge;
  for (const at of [...new Set([...mine, ...theirs].map((l) => l.at))].filter((x) => x > edge).sort()) { const m = met(at); if (on && !m) last = at; on = m; }
  return last;
}
/* claim-fit end */
// When the work a ticket serves last began to run again after a hold: of its running goals (all of them when
// none runs), the first to; null when one of those was never held.
export function resumedAt(t) {
  const gs = ticketGoals(t), running = gs.filter((g) => goalMode(g) === 'run' && g.status !== 'met');
  const starts = (running.length ? running : gs).map((g) => {
    let on = true, status = null, hold = null, at = null;
    for (const u of g.updates ?? []) {
      if (u.status !== undefined) status = u.status;
      if (u.hold !== undefined) hold = u.hold;
      const now = status !== 'abandoned' && (hold?.mode ?? 'run') === 'run';
      if (now && !on) at = u.at;
      on = now;
    }
    return at;
  });
  return starts.length && starts.every(Boolean) ? isoOf(Math.min(...starts.map((x) => Date.parse(x)))) : null;
}
// generated_regions (kit-889, cli-modules@1): regions a tool writes, such as a module's imports, named
// with the files they are in: [{ glob, region, check }], at most 20. Top level for home's paths, a repo
// link's own entry for that repo's, never inherited. Its shape, as validate words it; unset has no
// problems. A glob or check is one line of plain text: no control, line-break or bidi character.
export function generatedRegionProblems(v, at = 'settings.generated_regions') {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return [`${at}: a list of { "glob", "region", "check" }`];
  const out = v.length > 20 ? [`${at}: at most 20 entries`] : [];
  v.forEach((e, i) => {
    const w = `${at}[${i}]`;
    if (!isObj(e)) { out.push(`${w}: an object { "glob", "region", "check" }`); return; }
    if (typeof e.glob !== 'string' || !e.glob.trim() || UNSAFE_TEXT.test(e.glob)) out.push(`${w}: glob is a non-empty path glob`);
    if (typeof e.region !== 'string' || !PART_NAME.test(e.region)) out.push(`${w}: region is a part name`);
    if (typeof e.check !== 'string' || !e.check.trim() || UNSAFE_TEXT.test(e.check) || e.check.length > 2000) out.push(`${w}: check is a command (one line, at most 2,000 characters)`);
    for (const f of Object.keys(e)) if (!['glob', 'region', 'check'].includes(f)) out.push(`${w}: "${f}" is not a field (glob, region, check)`);
  });
  return out;
}
// The generated regions of a repo's file, from main's committed settings (read once per process): the
// region of each entry whose glob matches it; with file null, the entries. None when the repo has no
// value, or one with any problem (D4 and the gate are then as without it; checkTicket refuses it).
export function generatedRegionsFor(repoName, file, s = committedComponents()) {
  const v = repoName === 'home' ? s?.generated_regions : s?.links?.[repoName]?.generated_regions;
  if (!Array.isArray(v) || generatedRegionProblems(v).length) return [];
  return file === null ? v : [...new Set(v.filter((e) => pathMatches(e.glob, file)).map((e) => e.region))];
}
/* generated-files start */
// generated_files (kit-2126): files a tool writes whole, such as recorded test times: [{ glob, by }], at
// most 20; by says in words what writes them. Top level for home's paths, a repo link's own entry for that
// repo's, never inherited, as generated_regions. A touches entry that reaches such a file through a folder
// or a glob neither covers it nor overlaps another ticket there; one that names its exact path does both,
// and check-ticket lets it change the file once it was judged. Its shape, as validate words it.
// Braces the matcher can't read: one not closed, one inside another, or a * or ? inside them.
const oddBraces = (g) => /[{}]/.test(g.replace(/\{[^{}*?]*\}/g, ''));
export function generatedFileProblems(v, at = 'settings.generated_files') {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return [`${at}: a list of { "glob", "by" }`];
  const out = v.length > 20 ? [`${at}: at most 20 entries`] : [];
  v.forEach((e, i) => {
    const w = `${at}[${i}]`;
    if (!isObj(e)) { out.push(`${w}: an object { "glob", "by" }`); return; }
    if (typeof e.glob !== 'string' || !e.glob.trim() || UNSAFE_TEXT.test(e.glob) || e.glob.length > 300) out.push(`${w}: glob is a non-empty path glob of at most 300 characters`);
    else if (oddBraces(e.glob)) out.push(`${w}: glob's braces hold plain names only, as {a,b}: each is closed, with no *, ? or brace inside`);
    if (typeof e.by !== 'string' || !e.by.trim() || UNSAFE_TEXT.test(e.by) || e.by.length > 200) out.push(`${w}: by says what writes it (one line, at most 200 characters)`);
    for (const f of Object.keys(e)) if (!['glob', 'by'].includes(f)) out.push(`${w}: "${f}" is not a field (glob, by)`);
  });
  return out;
}
// The entries that match a repo's file, from main's committed settings; with file null, all of them. None
// when the repo has no value, or one with any problem (checkTicket refuses that one).
export function generatedFilesFor(repoName, file, s = committedComponents()) {
  const v = repoName === 'home' ? s?.generated_files : s?.links?.[repoName]?.generated_files;
  if (!Array.isArray(v) || generatedFileProblems(v).length) return [];
  return file === null ? v : v.filter((e) => pathMatches(e.glob, file));
}
// A ticket's entries that name exactly this file, or a part of it, and were judged since they were written.
export const judgedNamesOf = (t, file) => [...entrySpans(t)].filter(([e, s]) => s.judged && touchPath(e) === file).map(([e]) => e);
// What a plain path is at a repo's main: 'blob' (a file), 'tree' (a folder), or null (neither, or unreadable).
const kindCache = new Map();
function kindAtMain(repoName, p) {
  const k = `${repoName}\0${p}`;
  if (!kindCache.has(k)) {
    const R = repoReadable(repoName) ? repo(repoName) : null, ref = R?.mainRef();
    kindCache.set(k, (ref && R.git(['cat-file', '-t', `${ref}:${p}`])?.trim()) || null);
  }
  return kindCache.get(k);
}
// The paths an entry or a glob reaches, as a machine read a character at a time, built as globToRegex and
// globMatcher read them: steps[state] is [what it takes, the next state]…, ends the states a path may stop
// in. A character is a code unit, as it is to the matcher. ** takes a line break here and not there, so a
// file with one in its name can be taken for a generated file. kind says what a plain path is: a file is
// itself, a folder what is beneath it, null may be either.
const NAME_CHAR = Symbol('any but a slash'), ANY_CHAR = Symbol('any');
function pathMachine(g, kind = null) {
  const steps = [[]], skips = new Map();
  let at = 0;
  const step = (from, c) => { steps.push([]); steps[from].push([c, steps.length - 1]); return steps.length - 1; };
  if (!hasWild(g)) {
    for (const c of trimSlash(g).split('')) at = step(at, c);
    const ends = new Set(kind === 'tree' ? [] : [at]);
    if (kind !== 'blob') { at = step(step(at, '/'), ANY_CHAR); steps[at].push([ANY_CHAR, at]); ends.add(at); }
    return { steps, skips, ends };
  }
  for (let i = 0; i < g.length; i++) {
    const c = g[i], end = c === '{' ? g.indexOf('}', i) : -1;
    if (c === '*' && g[i + 1] === '*') { steps[at].push([ANY_CHAR, at]); i++; if (g[i + 1] === '/') i++; }
    else if (c === '*') steps[at].push([NAME_CHAR, at]);
    else if (c === '?') at = step(at, NAME_CHAR);
    else if (end !== -1) {
      const from = at, tails = g.slice(i + 1, end).split(',').map((alt) => { let x = from; for (const l of alt.split('')) x = step(x, l); return x; });
      steps.push([]);
      at = steps.length - 1;
      for (const x of tails) skips.set(x, [...(skips.get(x) ?? []), at]);
      i = end;
    } else at = step(at, c);
  }
  return { steps, skips, ends: new Set([at]) };
}
// Whether every path two entries share is a file a tool writes that they don't both name: then they don't
// overlap. Exact, by walking both entries and the globs together; anything not settled is an overlap.
const meetCache = new Map();
function meetOnlyInGenerated(pa, pb, repoName) {
  if (oddBraces(pa) || oddBraces(pb)) return false; // the matcher would throw on it, or misread it
  const globs = generatedFilesFor(repoName, null).map((e) => e.glob).filter((g) => globsOverlap(g, pa) && globsOverlap(g, pb));
  if (!globs.length) return false;
  const key = JSON.stringify([repoName, pa, pb, globs]);
  if (!meetCache.has(key)) meetCache.set(key, meetsOnlyIn(globs, [pa, pb].map((p) => [p, hasWild(p) ? null : p.endsWith('/') ? 'tree' : kindAtMain(repoName, p)])));
  return meetCache.get(key);
}
export function meetsOnlyIn(globs, [[pa, ka], [pb, kb]]) {
  if (pa === pb && !/[*?{]/.test(pa) && ka !== 'tree' && globs.some((g) => pathMatches(g, pa))) return false;
  const machines = [pathMachine(pa, ka), pathMachine(pb, kb), ...globs.map((g) => pathMachine(g))];
  const closed = (m, xs) => { const on = new Set(xs); for (const x of on) for (const y of m.skips.get(x) ?? []) on.add(y); return [...on].sort((x, y) => x - y); };
  const after = (m, on, c) => closed(m, on.flatMap((x) => m.steps[x].filter(([k]) => k === c || k === ANY_CHAR || (k === NAME_CHAR && c !== '/')).map(([, y]) => y)));
  const stops = (i, on) => on.some((x) => machines[i].ends.has(x));
  // every character some entry spells out, a slash, and one that none does
  const chars = new Set(['/', '\0', ...[pa, pb, ...globs].join('').split('')]);
  const seen = new Set(), walk = [{ on: machines.map((m) => closed(m, [0])), slash: true }];
  let met = false;
  for (const { on, slash } of walk) {
    if (!slash && stops(0, on[0]) && stops(1, on[1])) {
      if (!globs.some((_, i) => stops(i + 2, on[i + 2]))) return false;
      met = true;
    }
    for (const c of chars) {
      if (c === '/' && slash) continue; // a path has no empty name
      const next = on.map((x, i) => after(machines[i], x, c));
      if (!next[0].length || !next[1].length) continue;
      const k = `${c === '/'}|${next.join('|')}`;
      if (seen.has(k)) continue;
      if (seen.size >= 5000) return false;
      seen.add(k);
      walk.push({ on: next, slash: c === '/' });
    }
  }
  return met;
}
/* generated-files end */

// Live state of a ticket's worker: its last phase line, and its last line of any kind.
// each writer's lines, grouped once per read of the log: workerState is asked for every ticket, and
// filtering the whole log each time was minutes of a big fleet's tick (its profile)
export const linesOfWriter = (by) => memo('lines-of-writer', () => { const m = new Map(); for (const l of readLog().lines) (m.get(l.by) ?? m.set(l.by, []).get(l.by)).push(l); return m; }).get(by) ?? [];
export function workerState(id) {
  const mine = linesOfWriter(id);
  if (!mine.length) return null;
  const phases = mine.filter((l) => l.type === 'phase').sort((a, b) => a.at.localeCompare(b.at));
  const last = phases[phases.length - 1];
  const lastSeen = mine.map((l) => l.at).sort().pop();
  const cost = [...phases].reverse().find((p) => typeof p.usd === 'number');
  const w = {
    phase: last?.to ?? null, task: last?.task ?? null, note: last?.note ?? null, head_sha: last?.sha ?? null,
    started_at: phases[0]?.at ?? mine[0].at, last_seen: lastSeen,
    // the first line of the current phase run (liveness pings after it keep it)
    phase_started_at: phaseRunStart(phases)?.at ?? null,
    minutes_silent: Math.round((Date.now() - Date.parse(lastSeen)) / 60000),
  };
  // The spend, read on first use (kit-1364): reading it parses every agent's transcripts once, which a
  // caller after phases alone (the moves) never needs. Enumerable, so a spread or JSON sees the same
  // fields as before; an assignment replaces the getter with the value.
  let spent;
  const spend = () => (spent ??= spendByWho().get(id) ?? { usd: cost?.usd ?? 0, input_tokens: cost?.input_tokens ?? 0, output_tokens: cost?.output_tokens ?? 0 });
  for (const k of ['usd', 'input_tokens', 'output_tokens']) Object.defineProperty(w, k, { enumerable: true, configurable: true, get: () => spend()[k], set: (v) => Object.defineProperty(w, k, { value: v, enumerable: true, configurable: true, writable: true }) });
  return w;
}
// Active: a phase that isn't done or parked, not landed, and not ended (worker --end, --remove) since its
// last launch (heldSessionEnded): ended, it holds no slot and no files until a later launch. That is asked
// last, only of a worker some act ended, and once per read of the log: it reads every act, and each waiting
// ticket's overlap asks about each worker.
export const activeWorker = (id) => {
  const w = workerState(id);
  if (!w?.phase || ['done', 'parked'].includes(w.phase) || landedSha(id)) return false;
  const ever = memo('ever-ended-workers', () => new Set(logObjects('act').filter((a) => a.class === 'worker-slots').map((a) => /^ended worker ([^\s:]+)/.exec(String(a.what))?.[1])));
  if (!ever.has(id)) return true;
  const ended = memo('ended-workers', () => new Map());
  if (!ended.has(id)) ended.set(id, heldSessionEnded(`worker:${id}`));
  return !ended.get(id);
};
// A launch stopped before its agent ran: its last phase is 'starting', and neither its worktree
// (home's .worktrees/<id>, for a linked repo's ticket too) nor its tmux window is here. Stopped on
// purpose, removed with worker --remove --force, or a fleet moved here: nothing of it runs on this
// machine. A launch in progress always has its worktree before its window and its 'starting' line,
// so it never reads as stopped. Cheapest first: tmux is asked only when the other two agree.
export function stoppedLaunch(id) {
  if (lastPhaseOf(id)?.to !== 'starting') return false;
  if (fs.existsSync(path.join(mainRoot, '.worktrees', id))) return false;
  return /^no tmux (session|window)/.test(resolvePane(tmuxTarget(id)).problem ?? '');
}
// A worker that counts toward max_active_tickets, max_active_per_component and "active workers":
// active, not held on purpose, and not a stopped launch.
export const countsAsWorker = (t) => activeWorker(t.id) && !isHeld(t) && !stoppedLaunch(t.id);

// What a worker's pane is stuck on, if anything: a question the agent CLI put up (a permission or
// trust prompt, a y/n) or a usage-limit banner. The log can't show these (the worker is frozen
// mid-phase, so it isn't stale yet); the pane can. Only the bottom of the visible pane is read and
// nothing is typed here: clearing it is the supervisor's call (supervisor.md §11), and accounts-tick's
// for a limit stop. Once per process.
export const LIMIT_REACHED = '(usage|rate|session|weekly|daily|hourly|\\d+-hour) limit (reached|hit|exceeded)';
// The marks Claude Code starts its own status lines with: ⎿ under a reply, ■ ✖ ! on a stop or an
// error, ∷ from 2.1.347 (kit-1836). Every reader anchored on a line's first mark is built on this one
// class, so a new mark is added once; a reader adds its own (⏺ ●, a box's │) beside it.
export const PANE_MARK = '[⎿■✖!∷]';
export const LIMIT_HIT = `^(?:${PANE_MARK}\\s*)?you(?:['’]ve| have) hit your ([\\w-]+ )*limit`;
export const PANE_WAITS = [
  // a banner says the limit was reached or when it resets; "rate limit" on its own is too common in
  // code and prose the pane may be showing (see PANE_CODE)
  ['limit', new RegExp(`\\b${LIMIT_REACHED}\\b|${LIMIT_HIT}\\b|\\bresets? (at|in) \\d|^approaching (your )?usage limit`, 'i')],
  ['prompt', /Do you want to (proceed|make this edit|create|allow|run)|Do you trust the files|\[y\/n\]|\(y\/n\)|Press Enter to continue|❯\s*1\.\s*Yes|^Would you like to run the following command\?|^(?:Press enter to confirm or|Tab to amend ·) esc to cancel$/i],
];
// A folder-trust dialog: an agent asks whether to trust a folder it has never run in, as every new
// worktree is, and waits (Claude Code 2.1: "Quick safety check: …", "❯ No, exit", "Yes, I trust this
// folder", with no numbers). Its words are tied to the line start (after a box edge, the cursor and a
// number) and read only when nothing on the pane is busy, so the same words shown as an agent's own
// output (a spec it printed, a pane it captured) don't count. A prompt wait, like PANE_WAITS' own.
export const PANE_TRUST = /Do you trust (?:the (?:files|contents)|this (?:folder|directory|workspace))|^(?:[│|]\s*)?(?:❯\s*)?(?:\d+\.\s*)?Yes, I trust this (?:folder|directory|workspace)\b|^(?:[│|]\s*)?(?:Quick safety check:|Trust this folder\?)/i;
// A pane line that is content the agent is showing, not the agent's own UI: numbered source or diff
// lines, comments, and quoted output. A banner or prompt never looks like these.
export const PANE_CODE = /^(\d+\s|[+-]\s|#|\/\/|\/\*|\*\s|--\s|<!--|>\s|[│|]\s*\d+\s)/;
export const paneWaits = new Map();
