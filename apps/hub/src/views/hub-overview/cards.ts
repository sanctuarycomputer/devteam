// kit-1009: the Overview's cards, moved from hub.html (H:1149-1164, 1175-1291 and 1478-1623 at 38e0ef29) statement
// for statement, with their comments: the states, the elements, the mosaic, the fleet switches, the counts,
// openAt, the card's ⋯ menu and the card. plural, agoText, relNums and relCmp are lib/hub-overview-rules.ts's.
// Its only changes are `export `, the types, and the shell's variables read through hubShellState (hs.items,
// hs.fleetSet, hs.fleetBusy, hs.box, hs.urlOf, hs.ovBody); its two listeners (H:1512, 1513) are boot.ts's.
import { PULSE_STATES, escHtml, fleetSwitch, bindFleetSwitch } from '@shared/shell/shell';
import { buttonHtml } from '@shared/ui/button';
import { menuPopHtml } from '@shared/ui/menu-pop';
import { hubShellState as hs } from '../hub-shell/state';
import { frameFor, keyOf, select, setFleet } from '../hub-shell';
import { unflash } from '@shared/flash/flash';
import { presence, presenceFaces } from '@shared/presence';
import { countsOf } from '../hub-shell/counts';
import { agoText, heldPill, plural, relCmp, relNums, tabCounts } from '../../lib/hub-overview-rules';
import { tLine } from '../../lib/hub-overview-alerts';
import * as A from '../../lib/hub-overview-alerts';
import { hubOverviewState } from './state';
import { paintOverview } from './paint';

// The page's script is untyped JavaScript; a hello, a list entry or an element is any, as data's modules type it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

// a card's own alert, less the box's (lib/hub-overview-alerts.ts over the shell's items and the Overview's BOXMEM)
const ownAlert = (x: Loose) => A.ownAlert(x, hs.items, hubOverviewState.BOXMEM);

// ----- the Overview: every project on one page, to see at a glance that each is moving ----------
// Each card is that project's own hello (its pulse), as text. A dashboard on an older kit sends no
// pulse; its card says so and shows what it does send.
export const STATES = PULSE_STATES;
export const stateOf = (it: Loose): string => {
  if (it.goneAt) return 'gone';
  if (it.x.inbox === null || it.x.inbox === undefined) return 'starting';
  const st = Object.hasOwn(STATES, it.x.pulse?.state) ? it.x.pulse.state : 'unknown';
  // just parked or resumed from here, and its hello hasn't caught up
  if (it.x.pulse && hs.fleetSet.has(it.x.root)) { const m = modeOf(it); if (m === 'park') return 'parked'; if (st === 'parked') return 'unknown'; }
  return st;
};
export const el = (tag: string, cls?: string, text?: unknown): Loose => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = String(text); return e; };
// kit-1043: a @shared/ui component's string form as the node it writes, made in the page's document as el's is,
// so a site that builds its nodes renders the component and sets its handlers and fields on the node as before
export const htmlEl = (html: string): Loose => { const t = document.createElement('template'); t.innerHTML = html; return document.importNode(t.content, true).firstElementChild; };
// A part of the Overview a thread can be pinned on (the thread layer, below): named, with what it
// says, so a pin finds it again after a redraw.
export const pinOn = (e: Loose, part: string, says?: unknown): Loose => { e.dataset.pin = part; if (says !== undefined) e.dataset.says = String(says); return e; };
export function mosaic(days: number[], commits = false) {
  const box = el('div', 'ov-mosaic');
  const n = days.length;
  const max = Math.max(0, ...days);
  const today = new Date();
  const day0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const first = new Date(day0 - (n - 1) * 86400000);
  for (let i = 0; i < first.getUTCDay(); i++) box.append(el('i', 'pad'));
  days.forEach((c, i) => {
    const q = !c || !max ? 0 : Math.min(4, Math.ceil((c / max) * 4));
    const cell = el('i', q ? `l${q}` : '');
    const d = new Date(first.getTime() + i * 86400000);
    cell.title = `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}: ${commits ? `${plural(c, 'commit')} on main` : `${plural(c, 'thing', 'things')} the fleet logged`}`;
    box.append(cell);
  });
  box.setAttribute('role', 'img');
  const active = days.filter(Boolean).length;
  box.setAttribute('aria-label', `Activity over the last ${Math.round(n / 7)} weeks: ${active} active days`);
  return box;
}
export const modeOf = (it: Loose): string => {
  const said = ['park', 'drain'].includes(it.x.fleet?.mode) ? it.x.fleet.mode : 'run';
  const set = hs.fleetSet.get(it.x.root);
  if (!set) return said;
  if (set.mode !== said && Date.now() < set.until) return set.mode;
  hs.fleetSet.delete(it.x.root);
  return said;
};
// what the Overview can steer: a dashboard answering, on a kit that sends a pulse
export const steerable = (it: Loose): boolean => !it.goneAt && Boolean(it.x.pulse);
// The fleet switches (dashboard-shell@1's fleetSwitch, bound with bindFleetSwitch): one a card,
// keyed by its root, and the machine's in the header, keyed 'machine'. What each is doing outlives
// the redraws: a confirm waiting for its second press (5 s), what it is asking, its last error.
export const sw = new Map<string, Loose>(); // key -> { confirming: 'park'|'run'|null, until, busy, error }
export function swGet(key: string): Loose {
  const s_ = sw.get(key) ?? { confirming: null, until: 0, busy: null, error: null };
  return s_.confirming && s_.until <= Date.now() ? { ...s_, confirming: null } : s_;
}
export function swSet(key: string, patch: Loose): void {
  const next = { ...swGet(key), ...patch };
  if ('confirming' in patch && patch.confirming) { next.until = Date.now() + 5000; setTimeout(paintOverview, 5100); }
  sw.set(key, next);
  paintOverview();
}
// Run, Drain or Park for a card's project, or for every project the machine's press would change
export async function post(key: string, m: Loose): Promise<void> {
  const can = [...hs.items.values()].filter(steerable);
  const roots = key === 'machine' ? can.filter((it) => (m === 'run' ? modeOf(it) !== 'run' : m === 'drain' ? modeOf(it) === 'run' : modeOf(it) !== 'park')).map((it) => it.x.root) : [key];
  if (!roots.length) return void swSet(key, { confirming: null });
  const verb = ({ park: 'Parking', drain: 'Draining', run: 'Resuming' } as Record<string, string>)[m];
  swSet(key, { confirming: null, busy: key === 'machine' ? `${verb} ${plural(roots.length, 'project')}…` : `${verb}…`, error: null });
  await setFleet(roots, m);
  swSet(key, { busy: null, error: null });
}
// a switch, drawn by the shell's builder; its buttons named for the redraw's focus, Run asking
// first on a project partly held (it runs every goal)
export function switchEl(key: string, { scope, mode, counts, runConfirm = false }: Loose): Loose {
  const s_ = swGet(key);
  const fb = scope === 'row' ? hs.fleetBusy.get(key) : null;
  const div = el('div', 'sw');
  div.innerHTML = fleetSwitch({ scope, mode, counts, confirming: s_.confirming === 'park', busy: s_.busy ?? fb?.asking ?? null, error: null });
  for (const b of div.querySelectorAll('[data-fleet]') as NodeListOf<HTMLElement>) b.dataset.k = `${key}:${b.dataset.fleet}`;
  if (s_.confirming === 'run' && runConfirm) {
    const b: Loose = div.querySelector('[data-fleet=run]');
    b.textContent = 'Run every goal?';
    b.classList.add('confirm');
    b.dataset.confirm = '1';
    div.querySelector('.fleet-switch').dataset.confirming = '1';
  }
  bindFleetSwitch(div, {
    onPress: (m) => {
      // a new press: the last error (this switch's, or a machine op's on this card) goes
      if (hs.fleetBusy.get(key)?.error) hs.fleetBusy.delete(key);
      if (scope === 'row') { const it = hs.items.get(key); unflash(`fleet:${it ? keyOf(it) : key}`); } else unflash('fleet:*');
      // Run on a partly held project asks first even when it runs (it runs every goal); any other press of the mode it is in does nothing
      if (m === 'run' && runConfirm) return swSet(key, { confirming: 'run', error: null });
      if (m === mode) return;
      if (m === 'park') return swSet(key, { confirming: 'park', error: null });
      post(key, m);
    },
    onConfirm: (m) => { sw.set(key, { ...swGet(key), confirming: null }); post(key, m); },
    onCancel: () => swSet(key, { confirming: null }),
  });
  return div;
}
// a project's counts, as its tab and its Inbox stat show them: red questions, then its threads in
// their most pressing state's colour (tabCounts); on the stat, 0 when there are none
export function countsEl(x: Loose, stat = false): Loose {
  const { q, th } = tabCounts(x.inbox, x.threads);
  if (!q && !th) return stat ? document.createTextNode('0') : null;
  const c = el('span', 'tab-counts');
  if (q) { const n = el('span', 'n q', q); n.title = plural(q, 'open question'); c.append(n); }
  if (q && th) c.append(el('span', 'dim', '·'));
  if (th) { const n = el('span', `n th ${th.tone}`, th.n); n.title = th.title; c.append(n); }
  // the numbers' words, for a screen reader
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', [q ? plural(q, 'open question') : '', th ? th.title : ''].filter(Boolean).join(', '));
  return c;
}
// that project's dashboard, at a place in it: its frame pointed there, its tab chosen (a project
// with no address shows its panel)
function openAtOwn(root: string, hash: string): void {
  const it = hs.items.get(root);
  if (!it) return;
  // kept as its head, so the hub's address names it at once (its hub-route then agrees)
  it.head = hash;
  const had = it.frame;
  const f = frameFor(it);
  // a frame made just now is already at that head; one that was there is pointed at it in place, pushing
  // no history entry of its own, so Back and Forward step through the hub's own addresses
  if (had && f instanceof HTMLIFrameElement) {
    const to = `${hs.urlOf(it.x)}${hash}`;
    try { f.contentWindow!.location.replace(to); } catch { f.src = to; }
  }
  select(root);
}
// kit-1012: hub.html's openAt was a top-level function, so a test could reassign the page's global and count the
// shell's calls (hub-tab-bar A18). Here it is a value global (APPS.md's value form): client.tsx defines
// window.openAt over getOpenAt and setOpenAt, and every call, the cards' and the shell's, goes through openAt to
// whatever was assigned last.
let openAtNow: (root: string, hash: string) => void = openAtOwn;
export function getOpenAt(): (root: string, hash: string) => void { return openAtNow; }
export function setOpenAt(f: (root: string, hash: string) => void): void { openAtNow = f; }
export function openAt(root: string, hash: string): void { openAtNow(root, hash); }
// a card's ⋯: its root and port, and two ways to open its dashboard
export let menuPop: Loose = null;
// closed, the keyboard goes back to the ⋯ it came from (Escape), found by its data-k after a redraw
export function closeMenu(back = false): void {
  if (!menuPop) return;
  const root = menuPop.dataset.root;
  menuPop.remove();
  menuPop = null;
  if (back) [...hs.ovBody.querySelectorAll('.menu-btn')].find((b: Loose) => b.dataset.k === `${root}:menu`)?.focus({ preventScroll: true });
}
export function cardMenu(btn: Loose, it: Loose, { focus = true }: { focus?: boolean } = {}): void {
  const again = menuPop?.dataset.root === it.x.root;
  closeMenu();
  if (again) return;
  const m = htmlEl(menuPopHtml({ role: 'menu', data: { root: it.x.root } }));
  const mi = el('div', 'mi');
  // on box: 2 a project is its host, not its port; with no host, nothing to open in a new tab
  const url: Loose = hs.urlOf(it.x);
  for (const [k, v] of [['root', it.x.root] as [string, unknown], hs.box?.v === 2 ? ['host', url ? new URL(url).host : 'none'] : ['port', Number(it.x.port)]]) { const d = el('div'); d.append(el('span', '', k), el('b', '', v)); mi.append(d); }
  const open = htmlEl(buttonHtml({ type: 'button', role: 'menuitem', html: 'Open its dashboard' }));
  open.onclick = () => { closeMenu(); select(it.x.root); };
  const tab = url ? htmlEl(buttonHtml({ type: 'button', role: 'menuitem', html: 'Open in a new tab' })) : null;
  if (tab) tab.onclick = () => { closeMenu(); window.open(url, '_blank', 'noopener'); };
  m.append(mi, ...[open, tab].filter(Boolean));
  document.body.append(m);
  menuPop = m;
  const r = btn.getBoundingClientRect();
  m.style.top = `${Math.round(r.bottom + 4)}px`;
  m.style.left = `${Math.round(Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)))}px`;
  if (focus) open.focus({ preventScroll: true });
}
export function overviewCard(it: Loose, newest: number[] | null): Loose {
  const { x } = it;
  const p = x.pulse ?? null;
  const st = stateOf(it);
  const S = STATES[st];
  const card = el('article', `c6 card ov-card click${S.tone === 'red' ? ' blocked' : ''}`);
  card.dataset.root = x.root;
  pinOn(card, 'card', `${x.name}: ${S.label}`);
  // the standard head: the name, Partly blocked and the partly-held pill when they apply, the status pill, ⋯
  const head = el('div', 'card-head');
  const name = el('button', 'ov-name grow', x.name);
  name.type = 'button';
  name.dataset.k = `${x.root}:name`;
  name.title = `Open ${x.name}'s dashboard`;
  name.onclick = () => select(x.root);
  head.append(pinOn(name, 'name', x.name));
  // partly blocked is beside what the project is doing: it is still doing it
  if (p?.blocking === 'partial' && st !== 'blocked') { const pb = el('span', 'pill amber shrink'); pb.append(el('span', 't', 'Partly blocked')); pb.title = `${p.blocked_tickets} of ${p.open_tickets} open tickets wait on your answers`; head.append(pb); }
  const held = heldPill(x.fleet);
  if (held) {
    const a = el('a', 'pill amber shrink held-pill');
    a.href = '#';
    a.dataset.k = `${x.root}:held`;
    a.title = held.title;
    a.append(el('span', 't', held.text));
    a.onclick = (e: Loose) => { e.preventDefault(); openAt(x.root, '#goals'); };
    head.append(a);
  }
  // faces from the hello's present, only once the welcome named you, none on a stopped project; no data-face, so a click opens the project;
  // the stack is put in the head only when it has a face or a +n (an empty one would still be measured as a child of the head)
  const cardFaces = el('span', 'pres-sm ov-faces');
  cardFaces.setAttribute('data-card-faces', '');
  const meNow = presence.you();
  if (meNow && typeof meNow.id === 'string' && !it.goneAt && Array.isArray(x.present)) {
    const kept = x.present.slice(0, 50).filter((q: Loose) => q && typeof q === 'object' && !Array.isArray(q) && typeof q.id === 'string' && q.id && typeof q.name === 'string' && (q.level === 'full' || q.level === 'view') && q.id !== meNow.id);
    const extra = Math.max(0, kept.length - 3) + (Number.isInteger(x.present_more) && x.present_more > 0 ? x.present_more : 0);
    let html = kept.slice(0, 3).map((q: Loose) => presenceFaces.face({ ...q, level: null }, '', ` data-card-face="${escHtml(q.id)}" title="${escHtml(q.name + (q.level === 'view' ? ' · View only' : ''))}"`)).join('');
    if (extra > 0) html += `<span class="pres-face" data-card-more style="width: auto; padding: 0 4px; border-radius: 8px; background: var(--well); color: var(--fg-2)">+${extra}</span>`;
    cardFaces.innerHTML = html;
  }
  if (cardFaces.childElementCount) head.append(cardFaces);
  head.append(pinOn(el('span', `pill ${S.tone}`, S.label), 'state', S.label));
  const more = el('button', 'end menu-btn');
  // three dots, drawn: no font has to carry a glyph for them
  const dots = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  dots.setAttribute('viewBox', '0 0 16 16');
  dots.setAttribute('aria-hidden', 'true');
  for (const cx of [3, 8, 13]) { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('cx', String(cx)); c.setAttribute('cy', '8'); c.setAttribute('r', '1.5'); dots.append(c); }
  more.append(dots);
  more.type = 'button';
  more.dataset.k = `${x.root}:menu`;
  more.setAttribute('aria-label', 'More');
  more.setAttribute('aria-haspopup', 'menu');
  more.onclick = () => cardMenu(more, it);
  head.append(more);
  card.append(head);

  // a dashboard answering on a kit that sends no pulse: an older kit
  if (!p && !it.goneAt && typeof x.inbox === 'number') { card.append(el('p', 'hub-why', 'Update its kit to see what it is doing')); return card; }
  const body = el('div', 'hub-body');
  const stats = el('div', 'ov-stats');
  const stat = (part: string, k: string, v: Loose, cls = '') => { const s_ = pinOn(el('div', 'ov-stat'), part, `${k} ${typeof v === 'string' || typeof v === 'number' ? v : v.textContent}`); s_.append(el('span', 'k', k)); const vv = typeof v === 'object' ? v : el('span', `v ${cls}`.trim(), v); s_.append(vv); stats.append(s_); return s_; };
  const kit = x.kit ?? '?';
  const nums = relNums(kit);
  const behind = newest && nums && relCmp(nums, newest) < 0;
  const ks = stat('kit', 'Kit', String(kit).replace(/\+local$/, '+'), behind ? 'amber' : '');
  if (behind) ks.title = `Behind the newest kit here (v${newest.join('.')})`;
  else if (/\+local$/.test(String(kit))) ks.title = 'This release, with local changes to the kit';
  const inbox = el('button', 'v');
  inbox.type = 'button';
  inbox.dataset.k = `${x.root}:inbox`;
  inbox.title = `Open ${x.name}'s Inbox`;
  inbox.append(typeof x.inbox === 'number' ? countsEl(countsOf(it), true) : document.createTextNode('–'));
  inbox.onclick = () => openAt(x.root, '#overview?th=inbox');
  stat('inbox', 'Inbox', inbox);
  stat('working', 'Working', p ? p.working : x.fleet ? x.fleet.workers : '–');
  stat('moved', 'Last moved', p ? agoText(p.last_activity) : '–');
  body.append(stats);
  if (Array.isArray(p?.activity) && p.activity.length) {
    const act = pinOn(el('div', 'ov-act'), 'activity', 'Activity');
    act.append(mosaic(p.activity.slice(-371).map((n: unknown) => Math.max(0, Number(n) || 0)), p.activity_of === 'commits'), el('span', 'k', `${p.activity_of === 'commits' ? 'Commits, ' : ''}${Math.round(Math.min(371, p.activity.length) / 7)} weeks`));
    body.append(act);
  }
  card.append(body);

  // the top goal, +N more, and its merged bar: merged in green, waiting on the owner in amber
  if (p && !it.goneAt) {
    const g = el('div', 'hub-goal');
    const gt = pinOn(el('span', 'gt'), 'goal', p.goal ? `Goal: ${p.goal.title}` : 'No goal approved yet');
    gt.append(el('span', 't', p.goal ? p.goal.title : 'No goal approved yet'));
    const moreN = (Number(p.goals_open) || 0) - 1;
    if (p.goal && moreN > 0) gt.append(el('span', 'dim', `+${moreN} more`));
    if (p.goal) gt.title = `${p.goal.title}\nthe approved goal first in priority${p.goal.mode && p.goal.mode !== 'run' ? ` (${p.goal.mode === 'park' ? 'parked' : 'draining'})` : ''}`;
    const done = Math.max(0, Number(p.done_tickets) || 0), total = done + Math.max(0, Number(p.open_tickets) || 0), heldN = Math.max(0, Number(p.blocked_tickets) || 0);
    const words = total ? `${done} of ${total} merged${heldN ? ` · ${heldN} waiting on you` : ''}` : 'No tickets planned yet';
    const gp = pinOn(el('span', 'gp'), 'progress', words);
    const bar = el('span', 'ov-bar');
    const fill = el('span');
    fill.style.width = `${total ? (done / total) * 100 : 0}%`;
    bar.append(fill);
    if (heldN && total) { const h = el('span', 'held'); h.style.width = `${(heldN / total) * 100}%`; h.title = `${plural(heldN, 'ticket')} waiting on your answers`; bar.append(h); }
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(total));
    bar.setAttribute('aria-valuenow', String(done));
    gp.append(bar, el('span', 'w', words));
    g.append(gt, gp);
    card.append(g);
  }
  // the top goal's next move (pulse.next, kit-292), in the mock's order: Next, who holds it, what it
  // is (with its goal's title when that isn't the goal above), and for how long; red when it is
  // owed, stalled or no case fits
  const nx = p && !it.goneAt && p.next && typeof p.next === 'object' && typeof p.next.words === 'string' && p.next.words.trim() ? p.next : null;
  if (nx) {
    const WHO: Record<string, string> = { owner: 'You', supervisor: 'Supervisor', planner: 'Planner', worker: 'Worker', nobody: 'Nobody' };
    const flagged = ['owed', 'stalled', 'none'].includes(nx.flag);
    const since = Date.parse(nx.since);
    const m = Number.isFinite(since) ? Math.max(0, Math.round((Date.now() - since) / 60000)) : null;
    const age = m === null ? '' : `${nx.flag === 'owed' ? 'owed ' : nx.flag === 'stalled' ? 'stalled ' : ''}for ${m < 120 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`}`;
    const row = pinOn(el('div', 'hub-goal hub-next'), 'next', `Next: ${nx.words}`);
    const gt = el('span', 'gt');
    const elsewhere = typeof nx.title === 'string' && nx.title.trim() && nx.title.slice(0, 120).trim() !== String(p.goal?.title ?? '').trim();
    const t = el('span', 't', `${elsewhere ? `${nx.title.trim()}: ` : ''}${nx.words.trim()}`);
    if (flagged) t.style.color = 'var(--red-fg)';
    gt.append(el('span', 'dim', 'Next'), el('span', 'dim', Object.hasOwn(WHO, nx.holder) ? WHO[nx.holder] : 'Nobody'), t);
    row.append(gt, ...(age ? [el('span', 'dim', age)] : []));
    card.append(row);
  }

  // what needs the owner: its alert, a dashboard that stopped answering, the pulse's lines
  const own = ownAlert(x);
  const notes = [...(own ? [{ t: own, red: true }] : []), ...(it.goneAt ? [{ t: `Its dashboard stopped answering at ${new Date(it.goneAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`, red: true }] : []), ...((Array.isArray(p?.attention) ? p.attention : []).map((t: Loose) => ({ t: String(t), red: (st === 'stalled' && /moved/.test(t)) || /^Fully blocked/.test(t) || /, owed for \d+ (min|h|days)$/.test(t) })))];
  if (notes.length) {
    const ul = el('ul', 'ov-att');
    for (const n of notes.slice(0, 5)) ul.append(pinOn(el('li', n.red ? 'red' : '', n.t), 'attention', tLine(n.t, 200)));
    card.append(ul);
  }
  const foot = el('div', 'foot');
  if (steerable(it)) { const m = modeOf(it); foot.append(pinOn(switchEl(x.root, { scope: 'row', mode: m, runConfirm: Boolean(held) }), 'fleet', `Fleet: ${m}`)); }
  card.append(foot);
  return card;
}
