// kit-1770: Progress's Changelog tab, its DOM half (index.html's board lines, #1074): the tab bar and its panel, Unreleased's
// live feed, a card per release, the reader's place kept across a draw, Live and the ages that tick. The pure rules are
// lib/board-changelog.ts; the page's clock and the press that holds the reader are pageClock (changelog.ts); what
// index.html ran at load is changelog.client.tsx's. The card and badge are shared/ui's string forms, the same bytes.
import { CL_FRESH, clAgo, clGroups, clMaintNote, clRows } from '../../lib/board-changelog';
import { badgeHtml } from '../../shared/ui/badge';
import { cardHtml } from '../../shared/ui/card';
import { STALE } from '../data/boot';
import { focusBack, focusMark, peekFor } from '../peeks';
import { dbTable, esc, tabBar } from '../shell';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { when } from '../words';
import { pageClock } from './changelog';
import { filterTickets } from './progress';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it).
type Loose = any;

// How many feed rows and releases show until Show more (page memory), and each release table's sort.
export const CL_SHOW = { feed: 60, releases: 4 };
export const CL_SORT: Record<string, Loose> = {};
const clTime = (ms: number, pre: string, cls = 'cl-age') => `<time class="${cls}" datetime="${new Date(ms).toISOString()}" data-at="${ms}" data-pre="${esc(pre)}" title="${esc(when(ms))}">${esc((pre ? `${pre} ` : '') + clAgo(ms))}</time>`;
function clPr(r: Loose) {
  if (!r.pr) return '<span class="cl-pr"></span>';
  const base = (shell.DATA as Loose)?.progress?.changelog?.pr_base?.[r.repo];
  // a merge with no ticket: its PR link is the row's only one, so its name says what the row is
  const label = r.kind === 'chore' ? ` aria-label="${esc(`PR #${r.pr}, ${r.ckind}, ${r.id}`)}"` : '';
  return base ? `<a class="cl-pr" href="${esc(`${base}/pull/${r.pr}`)}" target="_blank" rel="noopener noreferrer" title="${esc(`${r.repo} #${r.pr}`)}"${label}>#${esc(r.pr)}</a>` : `<span class="cl-pr" title="${esc(r.repo)}">#${esc(r.pr)}</span>`;
}
// what a row names: a ticket links to its peek; a merge with no ticket shows its kind and branch
const clWhat = (r: Loose) => (r.kind === 'ticket'
  ? `<a class="cl-link" href="${esc(peekFor('ticket', r.id))}" title="${esc(r.title ? `${r.id}: ${r.title}` : r.id)}"><span class="cl-id">${esc((/^[a-z]+-\d+/.exec(r.id) || [r.id])[0])}</span><span class="cl-title">${esc(r.title || r.id)}</span></a>`
  : `${badgeHtml({ html: esc(r.ckind) })}${r.squash ? `<span class="cl-branch" title="${esc(r.id)}">${esc(r.id)}</span>` : `<code class="cl-branch" title="${esc(r.id)}">${esc(r.id)}</code>`}`);
// what a row shows but its age: a row whose sig is unchanged is kept as it is
const clSig = (r: Loose) => JSON.stringify([r.kind, r.id, r.title, r.ckind, r.squash, r.pr, r.repo, r.ms, (shell.DATA as Loose)?.progress?.changelog?.pr_base?.[r.repo]]);
const clFeedRow = (r: Loose) => `<li class="cl-row${Date.now() - r.ms < CL_FRESH ? ' fresh' : ''}" data-key="${esc(r.key)}" data-sig="${esc(clSig(r))}" data-kind="${r.kind}"><span class="cl-t">${clWhat(r)}</span>${clPr(r)}${clTime(r.ms, 'merged')}</li>`;
// The feed made to hold rows, in order: a row already there stays (so a merge that lands pops in above the rest,
// and nothing under the owner's pointer is redrawn), a new one is added, a gone one removed. The gone ones go first,
// so a kept row is moved only when it is out of place: a row taken out and put back loses the focus in it. The rows
// added.
function clFeedSync(ol: Loose, rows: Loose[]): number {
  const want = new Set(rows.map((r) => r.key));
  const have = new Map<string, Loose>();
  for (const li of [...ol.children]) if (want.has(li.dataset.key) && !have.has(li.dataset.key)) have.set(li.dataset.key, li); else li.remove();
  let at = ol.firstElementChild, added = 0;
  for (const r of rows) {
    let li: Loose = have.get(r.key);
    if (li && li.dataset.sig !== clSig(r)) { if (li === at) at = at.nextElementSibling; li.remove(); li = null; }
    if (!li) { const tpl = document.createElement('template'); tpl.innerHTML = clFeedRow(r); li = tpl.content.firstElementChild; added++; }
    if (li === at) at = at.nextElementSibling; else ol.insertBefore(li, at);
  }
  return added;
}
// Where the reader is, when scrolled below the feed's top: every feed row, Show more and release card on screen, top
// first, each with its place on the page; a card whose head is above the screen (taller than it) by its rows whose
// top is on screen (the first is the one being read: one cut by the screen's top is read already), then itself. After a draw the page scrolls by how far the first of them still there moved (clMoved), so a
// merge that pops in above, or the maintenance rows Show maintenance puts between a tall card's tickets, leave what is
// being read where it was. Null at the feed's top or above it (the new merge shows there).
function clAnchor(): Loose[] | null {
  const feed = $('cl-feed');
  if (!feed || feed.getBoundingClientRect().top >= 0) return null;
  const onScreen = (x: Loose) => { const r = x.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; };
  const on: Loose[] = [];
  for (const el of [...feed.children, $('cl-feed-more'), ...$('cl-releases')!.children] as Loose[]) {
    if (!onScreen(el)) continue;
    if (el.classList.contains('cl-rel') && el.getBoundingClientRect().top < 0) for (const tr of el.querySelectorAll('tr[data-key]')) { const y = tr.getBoundingClientRect().top; if (y >= 0 && y < window.innerHeight) on.push({ el: tr, rel: el.dataset.rel, row: tr.dataset.key }); }
    on.push({ el, key: el.dataset.key, rel: el.dataset.rel });
  }
  return on.map((c) => ({ ...c, y: c.el.getBoundingClientRect().top + window.scrollY }));
}
// How far the first anchor still on the page moved: the same element, or the one drawn again in its place (a feed row
// by its key, a release card by its tag, a card's row by both), skipping one that left (released, out of the goal, a
// maintenance row hidden); 0 when none is left.
function clMoved(a: Loose[] | null): number {
  for (const c of a || []) {
    const el = c.el.isConnected ? c.el
      : c.row !== undefined ? ([...$('cl-releases')!.querySelectorAll(':scope > .cl-rel tr[data-key]')] as Loose[]).find((x) => x.dataset.key === c.row && x.closest('.cl-rel').dataset.rel === c.rel)
      : c.key !== undefined ? ([...$('cl-feed')!.children] as Loose[]).find((x) => x.dataset.key === c.key)
        : c.rel !== undefined ? ([...$('cl-releases')!.children] as Loose[]).find((x) => x.dataset.rel === c.rel) : null;
    if (el) return el.getBoundingClientRect().top + window.scrollY - c.y;
  }
  return 0;
}
// what a release card shows but its ages: a card whose sig is unchanged is kept as it is
const clRelSig = (g: Loose, maint: boolean) => JSON.stringify([g.repo, g.tag, g.at, g.listed, g.rows.map(clSig), CL_SORT[`${g.repo} ${g.tag}`], (shell.DATA as Loose)?.progress?.changelog?.pr_base?.[g.repo], maint]);
function clRelCard(g: Loose, maint = false): string {
  const s = CL_SORT[`${g.repo} ${g.tag}`] || { col: 2, dir: -1 };
  const n = g.rows.filter((r: Loose) => r.kind === 'ticket').length, c = g.rows.length - n;
  const rows = g.rows.map((r: Loose) => ({ cells: [`<span class="cl-t">${clWhat(r)}</span>`, clPr(r), clTime(r.ms, '')], sort: [r.kind === 'ticket' ? r.id : `~${r.id}`, r.pr ?? -1, r.ms] }));
  const repo = g.repo !== 'home' ? ` · ${esc(g.repo)}` : '';
  const at = g.at === null ? '' : ` · released ${clTime(g.at, '', 'cl-rel-age')}`;
  // each row carries its merge's time, so the tick (run as the tab is drawn, then each second) tints a fresh one
  // a ticket's row opens its peek on a click; no row is a tab stop of its own: a ticket's title link opens the same
  // peek, and its PR link is the other stop, as in the feed. A maintenance row has nothing to open but its PR link.
  const table = dbTable(['Ticket', 'PR', 'Merged'], rows, { sort: s }).replace(/<tr class="click" data-row="(\d+)" tabindex="0"/g, (m, i) => (g.rows[Number(i)].kind === 'ticket'
    ? `<tr class="click" data-row="${i}" data-key="${esc(g.rows[Number(i)].key)}" data-at="${g.rows[Number(i)].ms}"` : `<tr data-row="${i}" data-key="${esc(g.rows[Number(i)].key)}" data-at="${g.rows[Number(i)].ms}"`));
  // the tag: its page in that repo on GitHub (the release, or the tag and what it holds); no link off GitHub
  const base = (shell.DATA as Loose)?.progress?.changelog?.pr_base?.[g.repo];
  const tag = base ? `<a class="tag" href="${esc(`${base}/releases/tag/${encodeURIComponent(g.tag)}`)}" target="_blank" rel="noopener noreferrer" title="${esc(`${g.tag} in ${g.repo} on GitHub`)}">${esc(g.tag)}</a>` : `<span class="tag" tabindex="-1">${esc(g.tag)}</span>`;
  return cardHtml({ flush: true, className: 'cl-rel', data: { sig: clRelSig(g, maint), rel: `${g.repo} ${g.tag}` }, html: `<div class="card-head"><i class="icon-tag" aria-hidden="true"></i><span class="grow">${tag}${repo}${at} · ${n} ticket${n === 1 ? '' : 's'}${!maint ? '' : g.listed ? ` · ${c} maintenance` : ' · maintenance not listed for older releases'}</span><span class="end">${badgeHtml({ tone: 'good', html: 'tagged' })}</span></div><div class="cl-tbl">${table}</div>` });
}
// The Changelog: Unreleased's live feed, then a card per release; drawn again only where its rows changed.
export function renderChangelog(p: Loose, f: Loose): void {
  const maint = !!f.maint && !f.goal;
  const rows = clRows(p, { tickets: f.goal ? filterTickets(p, `goal:${f.goal}`) : p.tickets, maint });
  const G = clGroups(rows, p.changelog?.releases || []);
  // where the reader is, before anything above the rows (the count, the note, None) is written
  const m = focusMark(), a = clAnchor();
  const t = G.unreleased.filter((r) => r.kind === 'ticket').length, c = G.unreleased.length - t;
  const n = `${t} ticket${t === 1 ? '' : 's'} merged, not in a release yet${maint ? ` · ${c} maintenance` : ''}`;
  if ($('cl-un-n')!.textContent !== n) $('cl-un-n')!.textContent = n;
  const note = clMaintNote(p, { maint: !!f.maint, goal: !!f.goal });
  if ($('cl-note')!.textContent !== note) $('cl-note')!.textContent = note;
  $('cl-note')!.hidden = !note;
  // nothing unreleased: None, as every empty state (the count above says 0)
  $('cl-empty')!.hidden = G.unreleased.length > 0;
  const shown = G.unreleased.slice(0, CL_SHOW.feed);
  clFeedSync($('cl-feed'), shown);
  const more = G.unreleased.length - shown.length;
  const mHtml = more > 0 ? `<button type="button" class="ghost" data-cl-more="feed">Show ${Math.min(more, 100)} more</button>` : '';
  if ($('cl-feed-more')!.innerHTML !== mHtml) $('cl-feed-more')!.innerHTML = mHtml;
  // a release cut above pushes the last card shown out: a card the reader has reached (on screen or above it) stays
  const reached = ([...$('cl-releases')!.querySelectorAll(':scope > .cl-rel')] as Loose[]).filter((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top < window.innerHeight; }).map((el) => el.dataset.rel);
  const last = Math.max(-1, ...reached.map((k) => G.releases.findIndex((g: Loose) => `${g.repo} ${g.tag}` === k)));
  if (last >= CL_SHOW.releases) CL_SHOW.releases = last + 1;
  const rels = G.releases.slice(0, CL_SHOW.releases);
  const rMore = G.releases.length - rels.length;
  const box = $('cl-releases');
  const rHtml = rMore > 0 ? `<button type="button" class="ghost" data-cl-more="releases">Show ${Math.min(rMore, 4)} more release${Math.min(rMore, 4) === 1 ? '' : 's'}</button>` : '';
  clRelSync(box, rels, maint, rHtml);
  // the page's draw puts the scroll back where it was when it began (RENDER_MARK): moved by as much
  const d = clMoved(a);
  m.y += d;
  if (pageClock.RENDER_MARK) pageClock.RENDER_MARK.y += d;
  focusBack(m);
}
// The releases made to hold rels, in order, as the feed's rows: a card whose sig is unchanged stays (so Show more adds
// its cards under the rest, and a merge redraws only its own card), a new or changed one is drawn, a gone one removed.
// Show more's button last.
function clRelSync(box: Loose, rels: Loose[], maint: boolean, more: string): void {
  let tail = box.querySelector(':scope > .cl-more');
  if (!tail) { tail = document.createElement('div'); tail.className = 'cl-more'; box.append(tail); }
  const have = new Map<string, Loose>([...box.querySelectorAll(':scope > .cl-rel')].map((el: Loose) => [el.dataset.rel, el]));
  let at = box.firstElementChild;
  for (const g of rels) {
    let el: Loose = have.get(`${g.repo} ${g.tag}`);
    have.delete(`${g.repo} ${g.tag}`);
    if (el && el.dataset.sig !== clRelSig(g, maint)) { if (el === at) at = at.nextElementSibling; el.remove(); el = null; }
    if (!el) { const tpl = document.createElement('template'); tpl.innerHTML = clRelCard(g, maint); el = tpl.content.firstElementChild; }
    if (el === at) at = at.nextElementSibling; else box.insertBefore(el, at);
  }
  for (const el of have.values()) el.remove();
  if (tail.innerHTML !== more) tail.innerHTML = more;
}
// Live while reads work and the server doesn't mark the data late: it knows how long this project's builds take
// (x-devteam-stale: a build past its last one's length and a margin, or failing), so a slow project's data, minutes
// old between builds, is still Live. Beside it, as plain words, how old the data is by the server's clock. In amber
// only when the server marks it late, or reads fail, saying which. No time of making: no age, and no Live.
function clLive(now = Date.now()): void {
  const el = $('cl-live');
  if (!el) return;
  const made = Date.parse((shell.DATA as Loose)?.generated_at);
  const known = !Number.isNaN(made);
  const live = pageClock.READ_OK && !STALE;
  el.hidden = live && !known;
  if (el.hidden) return;
  const ago = known ? clAgo(now - Math.max(0, now + pageClock.SERVER_SKEW - made), now) : '';
  const w = live ? 'Live' : !pageClock.READ_OK ? "Can't reach the dashboard" : 'Running late';
  const age = known ? ` · data from ${ago}` : ' · data age unknown';
  if ($('cl-live-t')!.textContent !== w) $('cl-live-t')!.textContent = w;
  if ($('cl-live-age')!.textContent !== age) $('cl-live-age')!.textContent = age;
  el.classList.toggle('behind', !live);
  el.title = `${live ? 'Merges show up as each data build lands.' : !pageClock.READ_OK ? 'Reading new data is failing; this page keeps trying.' : 'Newer data is taking longer than this project\'s builds take.'}${known ? ` This data was made ${ago}.` : ''}`;
}
// Every age on the tab ticks each second, and a merge stays fresh for its first ten minutes.
export function clTick(): void {
  if (shell.PAGE_NOW !== 'progress' || document.visibilityState === 'hidden') return;
  const pane: Loose = document.querySelector('#progress .pg-panel[data-panel="changelog"]');
  if (!pane || pane.hidden) return;
  const now = Date.now();
  clLive(now);
  for (const el of pane.querySelectorAll('time[data-at]')) {
    const ms = Number(el.dataset.at), w = (el.dataset.pre ? `${el.dataset.pre} ` : '') + clAgo(ms, now);
    if (el.textContent !== w) el.textContent = w;
    el.closest('.cl-row, tr')?.classList.toggle('fresh', el.classList.contains('cl-age') && now - ms < CL_FRESH);
  }
}
export const PG_TABS = [{ id: 'overview', label: 'Overview' }, { id: 'changelog', label: 'Changelog' }];
// Progress's bar (tabBar, its panel #pg-pane), written only when its HTML changed, and the tab's panel shown.
export function pgBar(tab: string): void {
  const box: Loose = $('pg-tabs');
  const html = tabBar({ tabs: PG_TABS, selected: tab, panel: 'pg-pane' });
  if (box.__html !== html) {
    const had = box.contains(document.activeElement) ? (document.activeElement as Loose).closest('[data-tab]')?.dataset.tab : null;
    box.__html = html;
    box.innerHTML = html;
    // the bar's name, as the mock has it
    box.querySelector('[role=tablist]')?.setAttribute('aria-label', 'Progress views');
    if (had) box.querySelector(`[data-tab="${had}"]`)?.focus();
  }
  $('pg-pane')!.setAttribute('aria-labelledby', `tab-pg-pane-${tab}`);
  document.querySelectorAll('#progress .pg-panel').forEach((x: Loose) => { x.hidden = x.dataset.panel !== tab; });
}
