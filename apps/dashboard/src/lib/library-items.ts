// kit-1002: the Library's four blocks of index.html that tests load alone (preview-cards, public-states, library-items,
// peek-artifacts), as index.html has them, with types: no imports but types, and no DOM at import, so compiled to
// lib-dist/lib/library-items.js (a lib module that imports code fails on Node from lib-dist/). What the blocks use from
// outside them comes through wireLibrary(), which src/views/library/wire.ts calls once with the real objects: the
// shell's page state (DATA, PREVIEWS: `shell.X`), overview's HELLO (`overviewState.HELLO`), library's LIB_KINDS
// (`libraryState.LIB_KINDS`), and the 11 functions of other views they call. A state object not wired is
// empty ({}) for shell and overviewState, so the blocks' `typeof X === 'undefined'` guards read it as index.html's
// blocks loaded alone read a page global they lack; libraryState unwired is undefined, so LIB_KINDS' first read throws.
// `Loose` is `any`: index.html's values have no declared types.
import type { libraryState as LibraryState } from '../views/library/state';
type Loose = any;
type Fn = (...a: Loose[]) => Loose;

const SEAMS = ['artHref', 'artSrc', 'artViewer', 'esc', 'fileHref', 'flink', 'linkify', 'psect', 'pvViewer', 'ticketMap', 'when'] as const;
export type LibraryWire = {
  shell: Loose;
  overviewState: Loose;
  libraryState: typeof LibraryState;
} & { [k in (typeof SEAMS)[number]]: Fn };

let shell: Loose = {};
let overviewState: Loose = {};
let libraryState: typeof LibraryState = undefined as Loose;
const wired: { [k: string]: Fn } = {};

// Each key given replaces that one state object or seam; a key left out keeps what it had.
export function wireLibrary(w: Partial<LibraryWire>): void {
  if (w.shell) shell = w.shell;
  if (w.overviewState) overviewState = w.overviewState;
  if (w.libraryState) libraryState = w.libraryState;
  for (const k of SEAMS) if (typeof w[k] === 'function') wired[k] = w[k];
}
const need = (n: string): Fn => {
  const f = wired[n];
  if (typeof f !== 'function') throw new Error(`library-items: ${n} is not wired`);
  return f;
};
const artHref = (...a: Loose[]) => need('artHref')(...a);
const artSrc = (...a: Loose[]) => need('artSrc')(...a);
const artViewer = (...a: Loose[]) => need('artViewer')(...a);
const esc = (...a: Loose[]) => need('esc')(...a);
const fileHref = (...a: Loose[]) => need('fileHref')(...a);
const flink = (...a: Loose[]) => need('flink')(...a);
const linkify = (...a: Loose[]) => need('linkify')(...a);
const psect = (...a: Loose[]) => need('psect')(...a);
const pvViewer = (...a: Loose[]) => need('pvViewer')(...a);
const ticketMap = (...a: Loose[]) => need('ticketMap')(...a);
const when = (...a: Loose[]) => need('when')(...a);

/* preview-cards start */
// project-hosts@1's label rule, with its reserved labels.
export const PROJECT_LABEL = /^(?!\d+$)(?!(?:term|public|www)$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// Who this dashboard is: /api/hello's answer; until it comes (or when it fails) the project the Library
// names; else, on a page the gateway marked as served (only it can set x-devteam-previews), the host's
// first label. The last two have no port.
export const pageHello = (loc: Loose) => {
  const h = typeof overviewState.HELLO === 'undefined' ? null : overviewState.HELLO;
  if (h?.name) return h;
  const n = typeof shell.DATA === 'undefined' ? null : shell.DATA?.library?.public?.project;
  if (n) return { name: n, port: null };
  const served = typeof shell.PREVIEWS !== 'undefined' && shell.PREVIEWS;
  return served ? { name: String(loc?.host ?? '').split('.')[0], port: null } : null;
};
// Where this page is on a box: <port>.<box>, or <project>.<box> when the first label is this
// project's own name (so the box's own name, or another project's, is never read as this one).
export function hostHere(loc: Loose, name: Loose) {
  const host = loc?.host || '';
  const m = /^(\d{1,5})\.([a-z0-9.-]*[a-z][a-z0-9.-]*(?::\d+)?)$/i.exec(host);
  if (m) return { box: m[2] };
  const n = /^([^.]+)\.([a-z0-9.-]*[a-z][a-z0-9.-]*(?::\d+)?)$/i.exec(host);
  return n && n[1] === name && PROJECT_LABEL.test(name) ? { box: n[2], named: true } : null;
}
// A preview's link for where this page is. Through the gateway the dashboard is on <port>.<box> or
// <project>.<box> and the preview on <name>.<box>; elsewhere it is 127.0.0.1:<port>, the owner's own machine.
export function previewHere(loc: Loose, served: Loose, hello: Loose = pageHello(loc)) {
  const h = served ? hostHere(loc, hello?.name) : null;
  return h ? { proto: loc.protocol, box: h.box } : null;
}
export const previewUrl = (me: Loose, p: Loose) => (me ? `${me.proto}//${p.name}.${me.box}/` : `http://127.0.0.1:${p.port}/`);
// The Library card: what the state is and what the owner can do about it.
export function previewState(p: Loose, now: Loose) {
  if (!(Date.parse(p.expires) > now)) return { state: 'expired', actions: ['stop'], since: null };
  if (p.up === null || p.up === undefined) return { state: 'checking', actions: ['open', 'copy', 'stop'], since: null };
  if (p.up) return { state: 'live', actions: ['open', 'copy', 'stop'], since: null };
  return p.run ? { state: 'not-running', actions: ['start', 'open', 'stop'], since: null } : { state: 'not-answering', actions: ['open', 'stop'], since: p.down_since || null };
}
// A question's link to a preview, with what the kit knows of it now. The question names only the
// preview, so the link is built here for this page's address.
export function previewLinkHtml(l: Loose, me: Loose, esc: Loose) {
  if (l.state === 'gone') return `<span>${esc(l.title)} <span class="muted">(no longer offered)</span></span>`;
  const state = ({ live: 'live', down: 'not answering', checking: 'checking' } as Loose)[l.state] ?? 'checking';
  return `<a href="${esc(previewUrl(me, { name: l.preview, port: l.port }))}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a> <span class="small muted">${state}</span>`;
}
/* preview-cards end */
/* public-states start */
// Publishing, as a landed card shows it. The log's newest artifact-publish line (a.published) says
// what the owner asked for, or what something wrote for them; the gateway's header says what the
// box serves, and that is the truth. A forged line can only make a card ask, and drift says when
// the line's tree isn't main's. Through the gateway this page is on <port>.<box> or <project>.<box>.
// This block loads alone in tests, so it reads the host itself; test/dashboard-host-links.test.mjs holds
// it to previewHere's answer on every project-hosts@1 label.
export const PUBLIC_LABEL = /^(?!\d+$)(?!(?:term|public|www)$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export function publicHere(loc: Loose, lib: Loose, hello: Loose = typeof pageHello === 'function' ? pageHello(loc) : null) {
  const host = loc?.host || '';
  const project = lib?.public?.project ?? null, root = lib?.public?.root ?? null;
  const m = /^(\d{1,5})\.([a-z0-9.-]*[a-z][a-z0-9.-]*(?::\d+)?)$/i.exec(host);
  if (m) return { proto: loc.protocol, port: Number(m[1]), box: m[2], project, root };
  const name = hello?.name ?? project;
  const n = /^([^.]+)\.([a-z0-9.-]*[a-z][a-z0-9.-]*(?::\d+)?)$/i.exec(host);
  if (!n || n[1] !== name || !PUBLIC_LABEL.test(name)) return null;
  // hello and the Library are read separately and can differ for a while: links name only this host's project
  return { proto: loc.protocol, port: hello?.port ?? null, box: n[2], project: project === n[1] ? project : null, root, named: true };
}
// A link can be built: a project host's links name the project, so one with none in settings has none.
export const canPublish = (me: Loose) => !!me && (!me.named || !!me.project);
export function publicState(a: Loose, pub: Loose, me: Loose) {
  const rec = a.published || null;
  // main has changed since the recorded publish: what would go up is not what the record names
  const drift = !!rec && rec.tree !== a.tree;
  if (!pub || !me) return { state: rec ? 'published' : 'none', rec, drift, from: null, actions: [] };
  const e = me.project && Object.hasOwn(pub, me.project) ? pub[me.project] : null;
  // the box's copy is this project's only when it came from this checkout (a port can change)
  const ours = !!e && e.root === me.root;
  const served = ours && e.artifacts && Object.hasOwn(e.artifacts, a.slug) ? e.artifacts[a.slug] : null;
  // private (artifact.json): never published; a copy the box still serves can only come down
  if (a.private) return { state: served ? 'public' : 'none', rec, drift, from: null, actions: served ? ['unpublish'] : rec ? ['forget'] : [] };
  if (served) return { state: 'public', rec, drift, from: me.port != null && e.port !== me.port ? e.port : null, actions: [...(rec && served !== a.tree ? ['update'] : []), ...(rec ? ['copy'] : []), 'unpublish'] };
  if (rec) return { state: 'not-live', rec, drift, from: null, actions: canPublish(me) ? [drift ? 'review' : 'restore', 'forget'] : ['forget'] };
  return { state: 'none', rec, drift, from: null, actions: me.project ? ['publish'] : [] };
}
// The gateway's own pages, on the box's name, by project on a project host and by port on <port>.<box>;
// the public link, on the project's host, or on public.<box> from <port>.<box>.
export const publicLinks = (me: Loose) => ({
  publish: (slugs: Loose) => `${me.proto}//${me.box}/public/publish?${me.named ? `project=${encodeURIComponent(me.project)}` : `port=${me.port}`}${slugs.map((s: Loose) => `&slug=${encodeURIComponent(s)}`).join('')}`,
  unpublish: (slug: Loose) => `${me.proto}//${me.box}/public/unpublish?${me.named ? '' : `port=${me.port}&`}project=${encodeURIComponent(me.project)}&slug=${encodeURIComponent(slug)}`,
  page: (slug: Loose) => (me.named ? `${me.proto}//${me.project}.${me.box}/${encodeURIComponent(slug)}/` : `${me.proto}//public.${me.box}/${encodeURIComponent(me.project)}/${encodeURIComponent(slug)}/`),
});
/* public-states end */
/* library-items start */
// The Library's items, pure: /api/data in, one card item per thing out, in kind order. Uses only its
// arguments; the page passes its own href helpers and previewState in ctx, so none is copied here.
// Each kind: [value, label, Lucide icon], in the grid's order. Archived (kit-936) is a pseudo-kind no item has:
// picked in the Kind filter it shows only the archived items, whatever their kind (libraryKeep).
// A ref's goals: goal:<id> itself, ticket:<id> and a bare ticket id (a session) through its feature,
// feature:<id> to the goals the roadmap gives it, plan-<feature> (a planner's session) by its feature
// and its planner row; [] for anything else.
export function libraryGoalIndex(data: Loose) {
  const rm = data?.ooda?.roadmap ?? {};
  const featGoals = new Map();
  const add = (f: Loose, g: Loose) => { if (f && g) featGoals.set(f, new Set([...(featGoals.get(f) ?? []), g])); };
  for (const g of rm.goals ?? []) for (const f of g.features ?? []) add(f, g.id);
  for (const [f, row] of Object.entries(rm.features ?? {})) for (const g of (row as Loose)?.goals ?? []) add(f, g);
  for (const p of data?.planners ?? []) for (const g of p.goals ?? []) add(p.feature, g);
  const ticketFeat = new Map();
  for (const t of [...(data?.tickets ?? []), ...(data?.progress?.tickets ?? [])]) if (t?.id && t.feature) ticketFeat.set(t.id, t.feature);
  const ofFeat = (f: Loose) => [...(featGoals.get(f) ?? [])];
  return (ref: Loose) => {
    const r = String(ref ?? '');
    const m = /^(goal|ticket|feature):(.+)$/.exec(r);
    if (m?.[1] === 'goal') return [m[2]];
    if (m?.[1] === 'ticket') return ticketFeat.has(m[2]) ? ofFeat(ticketFeat.get(m[2])) : [];
    if (m?.[1] === 'feature') return ofFeat(m[2]);
    if (r.startsWith('plan-')) return ofFeat(r.slice(5));
    return ticketFeat.has(r) ? ofFeat(ticketFeat.get(r)) : [];
  };
}
// A link's host for its thumbnail: its url's, else its remote's (git@host:…, ssh://[user@]host/…,
// https://host/…), else null.
export function linkHost(l: Loose) {
  const of = (u: Loose) => { try { return new URL(u).host || null; } catch { return null; } };
  if (l?.url) return of(l.url);
  const r = String(l?.remote ?? '');
  const scp = /^[^@/\s]+@([^:/\s]+):/.exec(r);
  if (scp) return scp[1].toLowerCase();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(r) ? of(r) : null;
}
// A remote's web page: an http(s) remote as given; git://host/path, git@host:org/repo and
// ssh://[user@]host[:port]/org/repo as https://host/...; each less a trailing .git. A local path or a
// file:// remote has none (null).
export function remoteWeb(remote: Loose) {
  const r = String(remote ?? '').trim();
  if (/^https?:\/\/[^/\s]/i.test(r)) return r.replace(/\.git$/, '');
  const m = /^git:\/\/([^:/\s]+)(?::\d+)?\/(.+)$/i.exec(r) ?? /^[^@/\s]+@([^:/\s]+):(.+)$/.exec(r) ?? /^ssh:\/\/(?:[^@/\s]+@)?([^:/\s]+)(?::\d+)?\/(.+)$/i.exec(r);
  return m ? `https://${m[1].toLowerCase()}/${m[2].replace(/\.git$/, '').replace(/^\/+/, '')}` : null;
}
export function libraryItems(data: Loose, now: Loose, ctx: Loose) {
  const lib = data?.library ?? {};
  const goalsOf = libraryGoalIndex(data);
  const goals = (refs: Loose) => [...new Set((refs ?? []).flatMap(goalsOf))];
  const by = Object.fromEntries(libraryState.LIB_KINDS.map(([k]: Loose) => [k, []]));
  // artifacts: one item per slug, in the server's order; the newest draft is what opens, the landed
  // row (if any) gives the publish state
  const slugs = new Map();
  for (const a of lib.artifacts ?? []) slugs.set(a.slug, [...(slugs.get(a.slug) ?? []), a]);
  for (const [slug, rows] of slugs) {
    const landed = rows.find((a: Loose) => a.at === 'main') ?? null;
    const drafts = rows.filter((a: Loose) => a.at !== 'main');
    const newest = drafts.reduce((x: Loose, a: Loose) => (!x || (Date.parse(a.updated_at ?? '') || 0) > (Date.parse(x.updated_at ?? '') || 0) ? a : x), null);
    const art = newest ?? landed;
    const kind = ['mock', 'diagram', 'docs'].includes(art.kind) ? art.kind : 'mock';
    // a broken manifest is shown by its slug and opens nothing here; its ↗ opens the viewer, which shows the error
    by[kind].push({
      id: `artifact:${slug}`, kind, title: art.error ? slug : art.title || slug,
      href: art.error ? null : ctx.artHref(slug, art.at), tab: ctx.artViewer(slug, art.at),
      summary: art.error ? null : art.summary ?? null, goals: goals(art.for), at: art.at, art, landed, drafts,
      preview: null, pstate: null, review: null, link: null, host: null, error: art.error ?? null,
      // the landed row's archived {at, by, goal} (kit-934), only with no draft of its own: a draft shows as today
      archived: !drafts.length && landed?.archived ? landed.archived : null,
    });
  }
  // a review page: each open review question, opened on its own page
  for (const q of data?.questions ?? []) {
    if (q?.kind !== 'review' || (q.status ?? 'open') !== 'open') continue;
    by.review.push({
      id: `review:${q.id}`, kind: 'review', title: q.review?.title ?? q.question, href: `#review/${encodeURIComponent(q.id)}`, tab: null,
      summary: null, goals: q.goal ? [q.goal] : q.ticket ? goalsOf(`ticket:${q.ticket}`) : [], at: null, art: null, landed: null, drafts: [],
      preview: null, pstate: null, review: q, link: null, host: null, error: null, archived: null,
    });
  }
  for (const p of lib.previews ?? []) {
    by.preview.push({
      id: `preview:${p.name}`, kind: 'preview', title: p.label || p.name, href: `#preview/${encodeURIComponent(p.name)}`, tab: ctx.pvViewer(p.name),
      summary: null, goals: goals([p.session]), at: null, art: null, landed: null, drafts: [],
      preview: p, pstate: ctx.previewState(p, now), review: null, link: null, host: null, error: null, archived: null,
    });
  }
  // a link opens its URL, or a path (with no remote) in the file peek, as linkOf does; in a new tab
  // (its ↗) the same, or a remote's web page, else (a local or file:// remote) its own peek
  for (const l of lib.links ?? []) {
    const href = l.url || (l.path && !l.remote ? ctx.fileHref({ path: l.path, title: l.title }) : null);
    by.link.push({
      id: `link:${l.id}`, kind: 'link', title: l.title || l.id, href, tab: href || remoteWeb(l.remote) || `#lib/${encodeURIComponent(`link:${l.id}`)}`,
      summary: l.notes ?? null, goals: goals(l.for), at: null, art: null, landed: null, drafts: [],
      preview: null, pstate: null, review: null, link: l, host: linkHost(l), error: null, archived: null,
    });
  }
  return libraryState.LIB_KINDS.flatMap(([k]: Loose) => by[k]);
}
// The Kind and Goal filters: an item with no goal is kept only when no goal is picked. An archived item is kept
// only under Kind Archived, which keeps nothing else (kit-936).
export const libraryKeep = (item: Loose, { kind, goal }: Loose = {}) => (kind === 'archived' ? !!item.archived : !item.archived && (!kind || item.kind === kind)) && (!goal || item.goals.includes(goal));
// an archived item's badge, on its card and in a peek's Artifacts list; '' for any other
export const libArchBadge = (x: Loose) => (x?.archived ? '<span class="badge lib-arch">Archived</span>' : '');
// An item's words as HTML, one copy for its card (renderLibrary) and its peek (openLib); these call the page's
// helpers (esc, linkify, flink, ticketMap, when, artSrc, previewUrl) when called, so the block still loads alone.
// a preview's state badge
export const LIB_PV_BADGE = { live: '<span class="badge good">live</span>', checking: '<span class="badge">checking</span>', 'not-running': '<span class="badge medium">not running</span>', 'not-answering': '<span class="badge medium">not answering</span>', expired: '<span class="badge">expired</span>' };
// a for ref as a link, its kind prefix dropped: a feature to its peek (linkify knows no feature ids), a goal or
// ticket as linkify makes it (its title), anything else as linkify leaves it
export const libForRef = (f: Loose) => { const m = /^(goal|ticket|feature):(.+)$/.exec(f ?? ''); return m?.[1] === 'feature' ? flink(m[2]) : linkify(m ? m[2] : f); };
export const libForRefs = (refs: Loose) => (refs ?? []).map(libForRef).join(', ');
// a draft's worktree by its id, as the spec writes it: a link to its ticket (the title on hover), else the id
export const libWtLink = (at: Loose) => { const t = ticketMap().get(at); return t ? `<a class="linkish" href="#ticket/${esc(encodeURIComponent(at))}" title="${esc(t.title)}">${esc(at)}</a>` : esc(at); };
// the publish state's badge (publicState's), and its details: where it is public, the record's date and channel
// (a forged line can look the same), drift; the details only where there is a record
export const libPubBadge = (ps: Loose) => (ps?.state === 'public' ? '<span class="badge good"><i class="icon-globe" aria-hidden="true"></i>Public</span>' : ps?.state === 'published' ? '<span class="badge">published</span>' : ps?.state === 'not-live' ? '<span class="badge medium">not live on this box</span>' : '');
export const libPubWords = (ps: Loose) => [
  ps.state === 'public' ? (ps.from ? `<span>from instance ${esc(ps.from)}</span>` : '<span>Public on this box</span>') : '',
  `<span class="muted">recorded ${esc(when(ps.rec.at))} from the ${ps.rec.channel === 'dashboard' ? 'dashboard' : 'terminal'}</span>`,
  ps.drift ? '<span class="lib-drift">changed on main since</span>' : '',
];
// a link's location: its URL, its remote and path, or its path
export const libLinkLoc = (l: Loose) => l.url || (l.remote ? `${l.remote}${l.path ? `:${l.path}` : ''}` : l.path || '');
// what the title and the thumbnail open: the item's href; a link's URL in a new tab
export const libGo = (x: Loose) => `${x.href ? ` href="${esc(x.href)}"` : ''}${x.kind === 'link' && x.link?.url ? ' target="_blank" rel="noopener noreferrer"' : ''}`;
// the thumbnail's box (an anchor opening what the title opens; data-thumb-src: the frame's src, or empty where only
// the kind's icon shows); a link's: its site's icon (removed on error, thumbsWatch) and its host, with no host the kind's icon
export const libThumb = (x: Loose, pvHere: Loose) => {
  const icon = libraryState.LIB_KINDS.find(([k]: Loose) => k === x.kind)![2];
  const src = x.art && !x.error ? artSrc(x.art.slug, x.art.at) : x.pstate?.state === 'live' ? previewUrl(pvHere, x.preview) : '';
  return `<a class="lib-thumb"${libGo(x)} tabindex="-1" aria-hidden="true" data-thumb-src="${esc(src)}">${x.link && x.host ? `<img src="https://${esc(x.host)}/favicon.ico" referrerpolicy="no-referrer" alt=""><span class="lib-host small muted">${esc(x.host)}</span>` : `<i class="icon-${icon}" aria-hidden="true"></i>`}</a>`;
};
/* library-items end */
/* peek-artifacts start */
// The artifacts a goal's, feature's, ticket's or thread's side peek lists (kit-320): kit-92's Library items,
// tied by the shown row's for refs, compared whole, archived ones too (badged). Uses only its arguments and esc, psect,
// LIB_KINDS, libraryItems, libArchBadge.
// The artifact items (mock, diagram, docs) tied to ref (goal:<g>, feature:<f>, ticket:<t>), in libraryItems' order; [] for any other ref.
export function peekArtifacts(data: Loose, ref: Loose, ctx: Loose) {
  const m = /^(goal|feature|ticket):(.+)$/.exec(String(ref ?? ''));
  if (!m) return [];
  const [, kind, id] = m;
  const ticketFeat = new Map();
  for (const t of [...(data?.tickets ?? []), ...(data?.progress?.tickets ?? [])]) if (t?.id && t.feature) ticketFeat.set(String(t.id), String(t.feature));
  const isTicket = (r: Loose, t: Loose) => r === `ticket:${t}` || r === t;
  const ofFeat = (r: Loose) => r === `feature:${id}` || r === `plan-${id}` || ticketFeat.get(r.startsWith('ticket:') ? r.slice(7) : r) === id;
  const ties = (x: Loose) => {
    if (kind === 'goal') return x.goals.includes(id);
    const refs = (x.art?.for ?? []).map((r: Loose) => String(r ?? ''));
    return kind === 'ticket' ? refs.some((r: Loose) => isTicket(r, id)) : refs.some(ofFeat);
  };
  return libraryItems(data, Date.now(), ctx).filter((x: Loose) => ['mock', 'diagram', 'docs'].includes(x.kind) && ties(x));
}
// The peek's Artifacts section: a card of links, each opening the viewer as the Library's title does (a broken one its
// Library peek, badged), with its kind and the draft it opens; '' for none.
export function peekArtSection(items: Loose) {
  if (!items?.length) return '';
  const li = (x: Loose) => {
    const word = libraryState.LIB_KINDS.find(([k]: Loose) => k === x.kind)?.[1] ?? '';
    const link = x.error
      ? `<a class="linkish" href="${esc(`#lib/${encodeURIComponent(`artifact:${x.art.slug}`)}`)}">${esc(x.art.slug)}</a> <span class="badge high">broken</span>`
      : `<a class="linkish" href="${esc(x.href)}">${esc(x.title)}</a>`;
    return `<li>${link}${x.archived ? ` ${libArchBadge(x)}` : ''} <span class="muted">· ${esc(word)}${x.at !== 'main' ? ` · draft in ${esc(x.at)}` : ''}</span></li>`;
  };
  return psect('Artifacts', `<ul>${items.map(li).join('')}</ul>`).replace(/^<div class="card psect"/, '<div class="card psect" data-peek-arts');
}
// The ctx renderLibrary passes libraryItems, read from the page's globals when called.
export const PEEK_ART_CTX = () => ({ previewState, artHref, artViewer, pvViewer, fileHref });
/* peek-artifacts end */
