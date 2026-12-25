// kit-1010: Your sign-in and People, from hub.html 2077-2566, in its order and words. The requests are root-absolute
// (APPS.md); the rules and words are lib/hub-settings-words.ts's, the inits and the passkey's encoding
// lib/hub-settings-passkey.ts's, each H's own line moved. The three page-level listeners are bootSettings()'s, which
// client.tsx's effect runs once. Nothing runs at the module's top level.
import { addedByLink, confirmDone, confirmText, newestNotice, OA_INTRO, OA_NAME_WORDS, INVITE_NAME_WORDS, oaDMon, oaFirst, oaInitials, oaPending, oaTypeName, oaWord, passkeyErrorText, peopleOf, RELOAD_CODES, removeRefusal } from '../../lib/hub-settings-words';
import { createOptions, finishBody, postInit } from '../../lib/hub-settings-passkey';
import { hubShellState as hs } from '../hub-shell/state';
import { escHtml } from '@shared/shell/shell';
import { badgeHtml } from '@shared/ui/badge';
import { buttonHtml } from '@shared/ui/button';
import { menuPopHtml } from '@shared/ui/menu-pop';
import { agoText, el, htmlEl, plural } from '../hub-overview';
import { tLine } from '../hub-threads';
import { paintSettings } from './settings';
import { hubSettingsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields (oaBody, oaKey, oaSending), and the box's JSON
type Loose = any;

// ----- Your sign-in and People (kit-249): the gateway's /auth routes, on a box whose /box.json
// names a role. Each section is one node, made once and kept across paintSettings' 10 s repaint (as
// the Notify control is), so an open menu, form, confirmation or link card, and what was typed in
// it, outlive the repaint; a section redraws only when its own data or state changes.
// (OA_ROLES is hubSettingsState.OA_ROLES: the shell reads it too.)
// methods and notices: the method list's; freshUntil: when this sign-in stops being fresh;
// list: People's answer; open: { id, kind } of the row's open box; panel: 'invite' | 'link';
// link: the one-time link card's words and link, held only while it shows; menu: the open ⋯
export const OA: Loose = { methods: null, notices: [], freshUntil: 0, list: null, at: 0, loading: false, open: null, panel: null, link: null, menu: null, askFresh: false };
export const SEC: Loose = { signIn: null, people: null, fresh: null };
export const oaBusy = () => Boolean(OA.open || OA.panel || OA.menu);
export const oaFresh = () => Date.now() < OA.freshUntil;
let oaToastEl: Loose = null;
let oaToastT: Loose = 0; // the toast's timer
export function oaToast(text: string): void {
  if (!oaToastEl) { oaToastEl = el('div', 'oa-toast'); oaToastEl.setAttribute('role', 'status'); document.body.append(oaToastEl); }
  oaToastEl.textContent = text;
  oaToastEl.classList.add('on');
  clearTimeout(oaToastT);
  oaToastT = setTimeout(() => oaToastEl.classList.remove('on'), 2400);
}
const oaButton = (words: string, cls: string, k: string, onclick: Loose) => { const b: Loose = htmlEl(buttonHtml({ type: 'button', className: cls, data: k ? { k: `settings:${k}` } : undefined, html: escHtml(words) })); b.onclick = onclick; return b; };
// A redraw of a section's body: whatever had the keyboard in it keeps it, found again by its data-k.
function oaReplace(body: Loose, parts: Loose[]) {
  const at = body.contains(document.activeElement) ? (document.activeElement as Loose).dataset.k : null;
  body.replaceChildren(...parts);
  if (at) body.querySelector(`[data-k="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
}
function oaSec(name: string) {
  const d: Loose = el('div', 'sec oa-sec');
  d.oaBody = el('div', 'rows');
  d.append(el('div', 'lbl', name), d.oaBody);
  return d;
}
async function oaGet(url: string) {
  try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
}
async function oaPost(path: string, body?: unknown): Promise<Loose> {
  try {
    const r = await fetch(path, postInit(body));
    return { status: r.status, json: await r.json().catch(() => ({})) };
  } catch (e) { return { status: 0, json: { error: (e as Loose).message } }; }
}
// The lists: when Settings opens, after each change, and on the 10 s draw while nothing is open.
// Each call is a fetch of its own, queued after any in flight, so the one after a change is never
// dropped; it resolves once its own answer is in. A section redraws only when its data changed.
let oaChain: Promise<unknown> = Promise.resolve();
export function oaLoad() {
  OA.loading = true;
  const run = oaChain.then(oaFetch).catch(() => {});
  oaChain = run;
  run.finally(() => { if (oaChain === run) OA.loading = false; });
  return run;
}
async function oaFetch() {
  const was = { signIn: JSON.stringify([OA.methods, OA.notices]), list: JSON.stringify(OA.list), grants: JSON.stringify([OA.grants, OA.list?.viewer?.id]) };
  const m = await oaGet('/auth/method/list');
  if (m && Array.isArray(m.methods)) {
    OA.methods = m.methods;
    OA.notices = Array.isArray(m.notices) ? m.notices : [];
    OA.freshUntil = Date.now() + (Number(m.fresh_ms) > 0 ? Number(m.fresh_ms) : 0);
  }
  // a failed fetch keeps the last good list: People, and any card open in it, stay; a 403 means this
  // viewer no longer sees People (their Admin was taken away), so the hub reads its role again
  let lost = false;
  if (hs.box?.people) {
    let r: Loose = null;
    try { r = await fetch(hs.box.people, { cache: 'no-store' }); } catch { /* the last good list stays */ }
    const l = r?.ok ? await r.json().catch(() => null) : null;
    if (l && l.viewer && Array.isArray(l.people)) OA.list = l;
    else if (r?.status === 403) lost = (await r.json().catch(() => null))?.code === 'not-allowed';
  }
  // Your computers and apps (kit-75): a failed fetch keeps the last good list; a gateway without
  // the route (404) never sets one, so no section shows
  const g = await oaGet('/auth/grant/list');
  if (g && Array.isArray(g.grants)) OA.grants = g.grants;
  OA.at = Date.now();
  if (lost) return refreshRole();
  const signIn = JSON.stringify([OA.methods, OA.notices]) !== was.signIn;
  const list = JSON.stringify(OA.list) !== was.list;
  const missing = Boolean(OA.list) && !SEC.people?.isConnected || Array.isArray(OA.grants) && !SEC.grants?.isConnected;
  if (signIn) oaDrawSignIn();
  if (Array.isArray(OA.grants) && JSON.stringify([OA.grants, OA.list?.viewer?.id]) !== was.grants) oaDrawGrants();
  if (OA.list && (list || !SEC.people)) oaDrawPeople();
  // Settings itself is painted again only when People or the grants should show and aren't there
  if (missing) paintSettings();
}
// The hub's own role, read again from /box.json: after this viewer handed the box over, or when the
// list refuses them (their Admin taken away in another tab). Only box.role and box.people change;
// People goes when they no longer see it, and Settings is painted again.
export async function refreshRole() {
  const b = await oaGet('/box.json');
  if (!b || !hs.box) return;
  hs.box.role = hubSettingsState.OA_ROLES.includes(b.role) ? b.role : null;
  // a level that changed while the hub was open (moved to View or back): the Terminal tab, the frames
  // and every control follow from the level at load, so the hub loads again
  const level = b.level === 'full' || b.level === 'view' ? b.level : null;
  if (level !== hs.box.level) return void location.reload();
  hs.box.people = peopleOf(hs.box.role, b.people, location.href, location.origin);
  if (!hs.box.people) { oaCloseMenu(); OA.list = null; OA.open = null; OA.openNode = null; OA.panel = null; OA.panelNode = null; OA.link = null; SEC.people = null; }
  oaRedraw();
}
// Each section's own redraw, unless something in it is open; then Settings is painted again.
function oaRedraw() {
  oaDrawSignIn();
  if (Array.isArray(OA.grants)) oaDrawGrants();
  if (hs.box?.people && OA.list) oaDrawPeople();
  paintSettings();
}
// What Settings shows of these, in order (People joins in where the owner and admins have it).
export function oaGroups() {
  const out = [SEC.signIn];
  // Your computers and apps (kit-75) under Your sign-in, once a list answered and its rows are drawn
  if (Array.isArray(OA.grants) && SEC.grants?.oaBody.childElementCount) out.push(SEC.grants);
  if (hs.box?.people && OA.list && SEC.people) out.push(SEC.people);
  return out;
}
// Confirm it's you: a change that needs a sign-in in the last five minutes, asked before sending.
function oaNeedFresh() {
  OA.askFresh = true;
  OA.open = null; OA.panel = null; OA.link = null;
  oaCloseMenu();
  oaRedraw();
  // Settings scrolls inside its own view, not the window: the note is at its top
  (document.getElementById('settings-view') as HTMLElement).scrollTo(0, 0);
  oaToast("Confirm it's you first");
}
export function oaFreshNote() {
  if (!SEC.fresh) {
    const n = SEC.fresh = el('div', 'oa-note');
    n.id = 'oa-fresh';
    const go: Loose = el('button', 'mini', 'Sign in again');
    go.type = 'button';
    go.dataset.k = 'settings:sign-in-again';
    go.onclick = () => location.assign(`/auth/login?next=${encodeURIComponent(`${location.origin}/#settings`)}`);
    n.append(el('p', '', "Confirm it's you to change this. You signed in more than five minutes ago; sign in again with your passkey, then make the change again."), go);
  }
  return SEC.fresh;
}

// Your sign-in: the added-method notice, each method with Remove, and Add a passkey.
const OA_NOTICE_KEY = 'devteam-oa-notice-ok';
const oaNoticeOk = () => { try { return localStorage.getItem(OA_NOTICE_KEY) ?? ''; } catch { return ''; } };
export function oaDrawSignIn() {
  if (!SEC.signIn) SEC.signIn = oaSec('Your sign-in');
  const owner = hs.box?.role === 'owner';
  const methods = OA.methods ?? [];
  const parts: Loose[] = [];
  // the newest method-added notice this device hasn't said OK to (notices come oldest first)
  const ok = oaNoticeOk();
  const n = newestNotice(OA.notices, ok);
  if (n) {
    const note = el('div', 'oa-note');
    note.id = 'oa-notice';
    const type = n.type === 'passkey' ? 'a passkey' : `a ${n.type}`;
    note.append(el('p', '', `A sign-in method (${type}) was added to your account on ${oaDMon(n.at)}, from a new link the box's owner sent. If you didn't ask for one, tell them.`), oaButton('OK', 'ghost mini', 'notice-ok', () => { try { localStorage.setItem(OA_NOTICE_KEY, n.at); } catch { /* the notice shows again */ } oaDrawSignIn(); }));
    parts.push(note);
  }
  parts.push(el('p', 'oa-intro', `Any of these signs you in to this box as you. Today a sign-in method is a passkey; other ways to sign in can be added here later. Keep at least one${owner ? ', and as the owner, at least one passkey' : ''}.`));
  for (const m of methods) {
    const row = el('div', 'rowline set-row method');
    const byLink = addedByLink(OA.notices, m);
    const r = el('span', 'r');
    r.append(el('span', 'dim', `added ${oaDMon(m.added_at)}${byLink ? ' by a new link' : ''} · used ${m.last_used ? agoText(m.last_used) : 'never'}`), oaButton('Remove', 'ghost mini', `remove-method:${m.id}`, () => oaRemoveMethod(m)));
    row.append(el('span', 't', `${oaTypeName(m.type)} · ${m.label}`), r);
    parts.push(row);
  }
  const tools = el('div', 'oa-tools');
  tools.append(oaButton('Add a passkey', 'ghost', 'add-passkey', oaAddPasskey));
  parts.push(tools);
  oaReplace(SEC.signIn.oaBody, parts);
}
// Your computers and apps (kit-75, hub-grant@1 §14): the grants /auth/grant/list answers, in
// OA.grants (null until a list answers: an older gateway's 404 shows no section). The owner's list
// holds everyone's: theirs under Yours, the rest under Other people's. Anyone else's list holds
// only their own. A grant the person revoked is gone; one that ended otherwise stays, greyed, with
// its reason and no Revoke. OA.grantOpen: the grant whose Revoke confirm is open.
export function oaDrawGrants() {
  if (!SEC.grants) { SEC.grants = oaSec('Your computers and apps'); SEC.grants.id = 'oa-grants'; }
  const owner = hs.box?.role === 'owner';
  // the owner and admins see People, whose answer names them; a member's list is only their own
  const me = hs.box?.people ? OA.list?.viewer?.id : null;
  if (hs.box?.people && !me) return;
  const str = (s: Loose, n: number) => tLine(typeof s === 'string' ? s : '', n);
  const ok = (g: Loose) => g && typeof g === 'object' && typeof g.id === 'string' && /^g-[A-Za-z0-9_-]{1,64}$/.test(g.id) && g.person && typeof g.person.id === 'string' && Array.isArray(g.scopes) && Number(g.created_at) > 0;
  const grants = (OA.grants ?? []).filter((g: Loose) => ok(g) && g.ended?.reason !== 'revoked');
  if (OA.grantOpen && !grants.some((g: Loose) => g.id === OA.grantOpen && !g.ended)) { OA.grantOpen = null; OA.grantNode = null; }
  const mine = grants.filter((g: Loose) => !me || g.person.id === me);
  const others = owner ? grants.filter((g: Loose) => me && g.person.id !== me) : [];
  const ENDED: Record<string, string> = { 'refresh reused': 'It was used from two places, so it stopped. Sign in again on that computer.', 'code reused': 'Its sign-in was used twice, so it stopped. Sign in again on that computer.', 'person removed': 'Its person was removed from this box.', 'passkeys changed': "This box's passkeys changed, so it stopped. Sign in again on that computer.", expired: 'It went unused too long, so it stopped. Sign in again on that computer.' };
  // a time outside Date's range (8.64e15 ms) reads as none, never a throw that stops Settings' paint
  const iso = (ms: unknown) => (Number(ms) > 0 && Number(ms) <= 8.64e15 ? new Date(Number(ms)).toISOString() : '');
  const name = (g: Loose) => { const c = str(g.client_name, 80) || 'an app', l = str(g.label, 80); return !l || l === c ? c : `${c} on ${l}`; };
  const row = (g: Loose) => {
    const theirs = me && g.person.id !== me;
    const d = el('div', `grant${g.ended ? ' ended' : ''}`);
    d.dataset.grant = g.id;
    const who = el('span', 'who');
    const nm = el('span', 'nm', name(g));
    if (theirs) nm.append(el('span', 'badge', str(g.person.name, 80) || 'someone'));
    if (g.ended) nm.append(el('span', 'badge red', `Ended: ${str(g.ended.reason, 40) || 'stopped'}`));
    const can = el('span', 'can');
    if (g.ended) can.textContent = Object.hasOwn(ENDED, g.ended.reason) ? ENDED[g.ended.reason] : 'It stopped. Sign in again on that computer.';
    else {
      const as = theirs ? 'them' : 'you';
      const words: Record<string, string> = { 'hub:read': `read this hub as ${as}`, 'threads:write': `post to threads as ${as}`, mcp: `connect MCP clients as ${as}`, bridge: 'hold the bridge to this hub' };
      const said = g.scopes.filter((s: Loose) => Object.hasOwn(words, s) || s === 'owner:act');
      can.append('Can ');
      said.forEach((s: Loose, i: number) => { if (i) can.append(', '); can.append(s === 'owner:act' ? el('b', '', 'answer your questions and press owner buttons') : words[s]); });
      if (!said.length) can.textContent = 'Can do nothing yet';
    }
    who.append(nm, can, el('span', 'when', `made ${oaDMon(iso(g.created_at))} · last used ${agoText(iso(g.last_used))}`));
    d.append(who);
    if (!g.ended) d.append(oaButton('Revoke', 'ghost mini', `revoke-grant:${g.id}`, () => { OA.grantOpen = g.id; OA.grantNode = null; oaDrawGrants(); SEC.grants.querySelector('#oa-grant-confirm button')?.focus({ preventScroll: true }); }));
    return d;
  };
  // the open confirm, kept across redraws (what has the keyboard in it stays)
  const confirmBox = (g: Loose) => {
    if (OA.grantNode?.oaKey === g.id) return OA.grantNode;
    const theirs = me && g.person.id !== me;
    const d = OA.grantNode = el('div', 'oa-confirm');
    d.id = 'oa-grant-confirm';
    d.oaKey = g.id;
    const p = el('p');
    p.append(el('b', '', `Revoke ${name(g)}?`), ` ${theirs ? `${str(g.person.name, 80) ? `${str(g.person.name, 80)}'s` : 'Their'} ${str(g.client_name, 80) || 'app'}` : 'It'} is signed out now and can't reach this hub again until ${theirs ? 'they sign' : 'you sign'} in on that computer again. Anything it already started stops within the hour.`);
    const acts = el('div', 'acts');
    acts.append(oaButton('Revoke', 'mini danger', 'confirm-revoke-grant', () => oaRevokeGrant(g, acts)), oaButton('Cancel', 'ghost mini', 'cancel-revoke-grant', () => { OA.grantOpen = null; OA.grantNode = null; oaDrawGrants(); }));
    d.append(p, acts);
    return d;
  };
  const list = (gs: Loose[], none: string) => {
    const wrap = el('div', 'oa-glist');
    if (!gs.length) wrap.append(el('div', 'grants-none', none));
    for (const g of gs) { wrap.append(row(g)); if (OA.grantOpen === g.id) wrap.append(confirmBox(g)); }
    return wrap;
  };
  const parts = [el('p', 'oa-intro', owner
    ? "Each of these can reach this hub as the person who allowed it, from a computer or an app. Revoke one and it's signed out at once; anything it already started stops within the hour. You see everyone's, and can revoke any."
    : "Each of these can reach this hub as you, from a computer or an app you allowed. Revoke one and it's signed out at once; anything it already started stops within the hour.")];
  if (owner) parts.push(el('div', 'oa-grp', 'Yours'));
  parts.push(list(mine, 'None'));
  if (owner) parts.push(el('div', 'oa-grp', "Other people's"), list(others, 'None'));
  oaReplace(SEC.grants.oaBody, parts);
}
// Revoke: the hub's form of hub-grant@1 §9's revoke, JSON { id } with this session. On 200 the row
// goes at once, with the toast; a refusal says the gateway's words, a failed request (status 0) the hub's own.
// Either way the list is read again.
async function oaRevokeGrant(g: Loose, acts: Loose) {
  for (const b of acts.querySelectorAll('button')) b.disabled = true;
  const r = await oaPost('/auth/grant/revoke', { id: g.id });
  OA.grantOpen = null;
  OA.grantNode = null;
  if (r.status === 200) {
    OA.grants = (OA.grants ?? []).filter((x: Loose) => x?.id !== g.id);
    oaToast('Revoked. That computer is signed out.');
  } else oaToast(r.status && typeof r.json?.error === 'string' && r.json.error ? tLine(r.json.error, 200) : "That didn't work; try again");
  oaDrawGrants();
  oaLoad();
}
async function oaRemoveMethod(m: Loose) {
  const methods = OA.methods ?? [];
  const owner = hs.box?.role === 'owner';
  // the gateway refuses these too; the hub says so in the mock's words before sending anything
  const no = removeRefusal(methods, owner, m);
  if (no) return oaToast(no);
  if (!oaFresh()) return oaNeedFresh();
  const r = await oaPost('/auth/method/remove', { id: m.id });
  if (r.status === 200) { oaToast('Removed. Sessions opened with it were signed out'); return oaLoad(); }
  await oaLoad();
  if (!oaFresh()) return oaNeedFresh();
  oaToast(r.json?.error || "That didn't work; try again");
}
// The gateway's add ceremony, in this page: its start, this device's passkey, its finish.
async function oaAddPasskey() {
  if (!oaFresh()) return oaNeedFresh();
  try {
    const o = await oaPost('/auth/method/passkey/start', { purpose: 'add' });
    if (o.status !== 200) throw new Error(o.json?.error || 'the box refused');
    const opts = createOptions(o.json);
    const c: Loose = await navigator.credentials.create({ publicKey: opts });
    const f = await oaPost('/auth/method/passkey/finish', finishBody(c));
    if (f.status !== 200) throw new Error(f.json?.error || 'the box refused');
    oaToast('Passkey added. Your device asked to make one');
    return oaLoad();
  } catch (e) {
    await oaLoad();
    if (!oaFresh()) return oaNeedFresh();
    return oaToast(passkeyErrorText(e));
  }
}
// People (the owner and admins): each person with their badge and line, a ⋯ menu from what the
// list says they may do, the box under the row it opened (rename or a confirmation), Invite someone
// and the one-time link card. The open box, card and link are nodes kept in OA (`openNode`,
// `panelNode`) so a redraw re-inserts them, typed text and all; the link lives only in its card.
const oaPeoplePath = (action: string) => hs.box.people.replace(/\/list$/, `/${action}`);
function oaBadge(x: Loose) {
  if (x.role === 'owner') return htmlEl(badgeHtml({ className: 'green', html: 'Owner' }));
  if (x.role === 'admin') return htmlEl(badgeHtml({ className: 'blue', html: 'Admin' }));
  if (oaPending(x)) return htmlEl(badgeHtml({ html: 'invited' }));
  return x.level === 'view' ? htmlEl(badgeHtml({ className: 'amber', html: 'View only' })) : htmlEl(badgeHtml({ html: 'Full' }));
}
function oaMeta(x: Loose) {
  const level = x.level === 'view' ? 'View only' : 'Full';
  if (oaPending(x)) {
    if (!x.link || x.link.expired) return `${level} · invite link expired`;
    return `${level} · invite link not used yet · expires in ${plural(Math.max(1, Math.round((x.link.expires - Date.now()) / 3600e3)), 'hour')}`;
  }
  // an expired new link stays on the row until it is revoked (kit-253 R3): Make admin and Make owner wait for that
  const newLink = x.link?.kind === 'new-link' ? (x.link.expired ? ' · a new link expired' : ' · a new link not used yet') : '';
  // your own row: you are signed in, reading it (a claim sets no last_seen), as the mock draws it
  return `${plural(x.methods, 'sign-in method')} · ${x.you ? 'signed in now' : x.last_seen ? `signed in ${agoText(x.last_seen)}` : 'never signed in'}${newLink}`;
}
// the ⋯ menu: one at a time, closed by Escape, a click outside it, or a choice
// The menu is placed on the body, fixed: Settings scrolling under it closes it, as a click outside does
// (bootSettings() adds that listener).
export function oaCloseMenu(back = false) {
  if (!OA.menu) return;
  const id = OA.menu.dataset.person;
  OA.menu.remove();
  OA.menu = null;
  if (back) SEC.people?.querySelector(`[data-k="settings:menu:${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}
function oaOpenMenu(btn: Loose, x: Loose) {
  const again = OA.menu?.dataset.person === x.id;
  oaCloseMenu();
  if (again) return;
  const m = htmlEl(menuPopHtml({ className: 'oa-menu', role: 'menu', data: { person: x.id } }));
  for (const a of x.actions.filter((a: string) => oaWord(x, a))) {
    const b: Loose = htmlEl(buttonHtml({ type: 'button', className: a === 'remove' || a === 'revoke' ? 'red' : '', role: 'menuitem', html: escHtml(oaWord(x, a)) }));
    b.onclick = () => { oaCloseMenu(); OA.open = { id: x.id, kind: a }; OA.openNode = null; OA.panel = null; OA.panelNode = null; oaDrawPeople(); SEC.people.querySelector('#oa-rename input, #oa-confirm button')?.focus({ preventScroll: true }); };
    m.append(b);
  }
  // Tab out of it closes it. Only when focus lands somewhere named: a mouse press in Safari or
  // Firefox focuses nothing (relatedTarget null), and a click outside is the pointerdown's to close.
  m.addEventListener('focusout', (e: FocusEvent) => { if (e.relatedTarget && !m.contains(e.relatedTarget as Node) && e.relatedTarget !== btn) oaCloseMenu(); });
  // Tab in it: closed, the keyboard back on its ⋯, and the browser's Tab goes on from there (the
  // menu is the body's last child, so from it Tab would leave the page)
  m.addEventListener('keydown', (e: KeyboardEvent) => { if (e.key === 'Tab') oaCloseMenu(true); });
  document.body.append(m);
  OA.menu = m;
  const r = btn.getBoundingClientRect();
  const h = m.offsetHeight;
  const w = m.offsetWidth;
  m.style.top = `${Math.round(r.bottom + 4 + h > innerHeight - 8 ? Math.max(8, r.top - h - 4) : r.bottom + 4)}px`;
  m.style.left = `${Math.round(Math.max(8, Math.min(r.right - w, innerWidth - w - 8)))}px`;
  m.querySelector('button')?.focus({ preventScroll: true });
}
const oaDots = () => {
  const dots = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  dots.setAttribute('viewBox', '0 0 16 16');
  dots.setAttribute('aria-hidden', 'true');
  for (const cx of [3, 8, 13]) { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('cx', String(cx)); c.setAttribute('cy', '8'); c.setAttribute('r', '1.5'); dots.append(c); }
  return dots;
};
function oaPersonRow(x: Loose) {
  const r = el('div', 'person');
  r.dataset.id = x.id;
  const who = el('span', 'who');
  const nm = el('span', 'nm');
  nm.append(document.createTextNode(x.name));
  if (x.you) nm.append(' ', el('span', 'dim', '(you)'));
  nm.append(' ', oaBadge(x));
  who.append(nm, el('span', 'pmeta', oaMeta(x)));
  r.append(el('span', 'av', oaInitials(x.name)), who);
  if (x.actions.some((a: string) => oaWord(x, a))) {
    const b: Loose = el('button', 'menu-btn');
    b.type = 'button';
    b.dataset.k = `settings:menu:${x.id}`;
    b.setAttribute('aria-label', `Actions for ${x.name}`);
    b.setAttribute('aria-haspopup', 'menu');
    b.append(oaDots());
    b.onclick = () => oaOpenMenu(b, x);
    r.append(b);
  }
  return r;
}
// What a refusal does here: a name's words under its field, Confirm it's you, or the gateway's
// sentence as a toast (a stale change also reloads the list, and closes what was open).
function oaRefused(r: Loose, err?: Loose, names?: Record<string, string>) {
  const code = r.json?.code;
  if (err && names?.[code]) { err.textContent = names[code]; return; }
  if (code === 'fresh-sign-in') return oaNeedFresh();
  oaToast(r.json?.error || "That didn't work; try again");
  if (RELOAD_CODES.includes(code) || r.status === 401) { OA.open = null; OA.openNode = null; oaDrawPeople(); oaLoad(); }
}
// One request at a time from a box or card: its buttons are disabled until the answer is in.
async function oaSending(d: Loose, fn: () => Promise<unknown>) {
  if (d.oaSending) return;
  d.oaSending = true;
  const bs: Loose[] = [...d.querySelectorAll('button')];
  for (const b of bs) b.disabled = true;
  try { await fn(); } finally { d.oaSending = false; for (const b of bs) b.disabled = false; }
}
function oaRenameBox(x: Loose) {
  const d = el('div', 'oa-confirm');
  d.id = 'oa-rename';
  const inp: Loose = el('input', 'oa-inp');
  inp.type = 'text';
  inp.maxLength = 60;
  inp.autocomplete = 'off';
  inp.value = x.name;
  inp.dataset.k = 'settings:rename';
  inp.setAttribute('aria-label', 'New name');
  const err = el('div', 'oa-err');
  err.setAttribute('role', 'alert');
  const save = () => oaSending(d, async () => {
    err.textContent = '';
    const name = inp.value.trim();
    const r = await oaPost(oaPeoplePath('rename'), { id: x.id, rev: x.rev, name: inp.value });
    if (r.status !== 200) return oaRefused(r, err, OA_NAME_WORDS);
    OA.open = null; OA.openNode = null;
    oaDrawPeople();
    oaToast(`Renamed to ${name.normalize('NFC')}`);
    oaLoad();
  });
  inp.onkeydown = (e: KeyboardEvent) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); oaCancel(); } };
  const acts = el('div', 'acts');
  acts.append(oaButton('Save', 'mini', 'rename-save', save), oaButton('Cancel', 'ghost mini', 'rename-cancel', oaCancel));
  d.append(el('p', '', x.you ? 'Your name, as others here see it:' : 'Their name, as everyone here sees it:'), inp, err, acts);
  return d;
}
function oaCancel() { OA.open = null; OA.openNode = null; OA.panel = null; OA.panelNode = null; oaDrawPeople(); }
function oaConfirmBox(x: Loose, kind: string) {
  const f = oaFirst(x.name);
  const leave = kind === 'remove' && x.you;
  const { words, yes, extra } = confirmText(x, kind);
  const d = el('div', 'oa-confirm');
  d.id = 'oa-confirm';
  const go = () => oaSending(d, async () => {
    const r = await oaPost(oaPeoplePath(kind), { id: x.id, rev: x.rev, ...extra });
    if (r.status !== 200) return oaRefused(r);
    // Leave: this session is gone (its cookie cleared), so nothing here is repainted against it
    if (leave) return location.replace('/auth/login');
    OA.open = null; OA.openNode = null;
    if (kind === 'relink') return oaShowLink(`Send this link to ${f} yourself`, `It works once, for 24 hours. Opening it adds a passkey to ${f}'s account.`, r.json.link);
    oaDrawPeople();
    oaToast(confirmDone(x, kind));
    // after a hand-over this viewer is an admin: the hub reads its role again, then the list
    if (kind === 'transfer') await refreshRole();
    oaLoad();
  });
  const acts = el('div', 'acts');
  acts.append(oaButton(yes, kind === 'remove' || kind === 'revoke' ? 'mini danger' : 'mini', `confirm-${kind}`, go), oaButton('Cancel', 'ghost mini', 'confirm-cancel', oaCancel));
  d.append(el('p', '', words), acts);
  return d;
}
function oaShowLink(head: string, text: string, url: unknown) {
  OA.panel = 'link';
  OA.panelNode = null;
  OA.link = { head, text, url: String(url ?? '') };
  oaDrawPeople();
  oaLoad();
}
function oaInviteCard() {
  const d = el('div', 'oa-card');
  d.id = 'oa-invite';
  const inp: Loose = el('input', 'oa-inp');
  inp.type = 'text';
  inp.maxLength = 60;
  inp.autocomplete = 'off';
  inp.placeholder = 'Their name';
  inp.dataset.k = 'settings:invite-name';
  inp.setAttribute('aria-label', 'Their name');
  const pick = el('fieldset', 'lvl-pick');
  const card = (value: string, name: string, text: string) => {
    const opt = el('label', 'lvl-opt');
    const radio: Loose = el('input');
    radio.type = 'radio';
    radio.name = 'oa-level';
    radio.value = value;
    radio.checked = value === 'full';
    radio.dataset.k = `settings:invite-${value}`;
    const words = el('span');
    words.append(el('b', '', name), el('span', '', text));
    opt.append(radio, words);
    return opt;
  };
  pick.append(el('legend', '', 'Level'),
    card('full', 'Full', "Everything you can do here except People: answer questions, steer supervisors, open the terminal. The terminal reaches every repo and the box's GitHub and AI logins."),
    card('view', 'View only', 'Sees everything here: the hub, dashboards, artifacts, boards, goals and what agents print. Changes nothing and has no terminal. One exception: opening a running preview can set off what that app does when a page opens.'));
  const err = el('div', 'oa-err');
  err.setAttribute('role', 'alert');
  const make = () => oaSending(d, async () => {
    err.textContent = '';
    const level = (pick.querySelector('input[name="oa-level"]:checked') as Loose)?.value === 'view' ? 'view' : 'full';
    const r = await oaPost(oaPeoplePath('invite'), { name: inp.value, level });
    if (r.status !== 200) return oaRefused(r, err, INVITE_NAME_WORDS);
    oaShowLink(`Send this link to ${oaFirst(inp.value)} yourself`, `It works once, for 24 hours. Whoever opens it first makes a passkey and joins as ${level === 'view' ? 'view only' : 'full'}.`, r.json.link);
  });
  inp.onkeydown = (e: KeyboardEvent) => { if (e.key === 'Enter') make(); };
  const acts = el('div', 'acts');
  acts.append(oaButton('Make the invite link', '', 'invite-make', make), oaButton('Cancel', 'ghost', 'invite-cancel', oaCancel));
  d.append(el('h3', '', 'Invite someone'), el('p', '', 'They get a link that works once, for 24 hours. You send it to them yourself.'), inp, pick, err, acts);
  return d;
}
function oaLinkCard() {
  const d = el('div', 'oa-card');
  d.id = 'oa-link';
  const box_ = el('div', 'linkbox');
  const copy: Loose = oaButton('Copy', 'ghost mini', 'link-copy', () => { try { navigator.clipboard?.writeText(OA.link.url).catch(() => {}); } catch { /* no clipboard */ } copy.textContent = 'Copied'; });
  box_.append(el('code', '', OA.link.url), copy);
  const warn = el('div', 'oa-warn');
  warn.append(el('span', '', 'Send it privately, in a message to them, not in a thread on this box: whoever opens it first can use it. It is shown only now.'));
  const acts = el('div', 'acts');
  // Done drops the link: it was only ever in this card
  acts.append(oaButton('Done', '', 'link-done', () => { OA.link = null; oaCancel(); SEC.people?.querySelector('[data-k="settings:invite"]')?.focus({ preventScroll: true }); }));
  d.append(el('h3', '', OA.link.head), el('p', '', OA.link.text), box_, warn, acts);
  return d;
}
export function oaDrawPeople() {
  if (!SEC.people) { SEC.people = oaSec('People'); SEC.people.id = 'oa-people'; }
  const list = OA.list;
  if (!list) return;
  // an open box or card whose row went (removed in another tab, say) goes with it
  if (OA.open && !list.people.some((x: Loose) => x.id === OA.open.id)) { OA.open = null; OA.openNode = null; }
  const parts: Loose[] = [el('p', 'oa-intro', (OA_INTRO as Record<string, string>)[list.viewer.role] ?? OA_INTRO.admin)];
  const rows = el('div', 'oa-plist');
  rows.hidden = OA.panel === 'link';
  for (const x of list.people) {
    rows.append(oaPersonRow(x));
    if (OA.open?.id === x.id) {
      const key = `${x.id}:${OA.open.kind}`;
      if (OA.openNode?.oaKey !== key) { OA.openNode = OA.open.kind === 'rename' ? oaRenameBox(x) : oaConfirmBox(x, OA.open.kind); OA.openNode.oaKey = key; }
      rows.append(OA.openNode);
    }
  }
  parts.push(rows);
  if (OA.panel === 'link' && !OA.link) OA.panel = null;
  if (OA.panel) {
    if (OA.panelNode?.oaKey !== OA.panel) { OA.panelNode = OA.panel === 'invite' ? oaInviteCard() : oaLinkCard(); OA.panelNode.oaKey = OA.panel; }
    parts.push(OA.panelNode);
  } else if (list.viewer.invite) {
    const tools = el('div', 'oa-tools');
    tools.append(oaButton('Invite someone', '', 'invite', () => { OA.open = null; OA.openNode = null; OA.panel = 'invite'; OA.panelNode = null; oaDrawPeople(); SEC.people.querySelector('#oa-invite input')?.focus({ preventScroll: true }); }));
    parts.push(tools);
  }
  oaReplace(SEC.people.oaBody, parts);
}

// The three page-level listeners of hub.html 2320, 2357 and 2358, in that order, added once (client.tsx's effect).
export function bootSettings() {
  const setEl = document.getElementById('settings-view') as HTMLElement;
  setEl.addEventListener('scroll', () => oaCloseMenu(), { passive: true });
  document.addEventListener('keydown', (e: KeyboardEvent) => { if (e.key === 'Escape' && OA.menu) oaCloseMenu(true); });
  window.addEventListener('pointerdown', (e: PointerEvent) => { if (OA.menu && !OA.menu.contains(e.target) && !(e.target as Loose).closest?.('.person .menu-btn')) oaCloseMenu(); }, true);
  // ruling 2 (m-20261129-052230853): hub.html's top-level OA, read by name by org-access.people-page's page
  // script (its one reader), which COMPAT.md's scan missed; a carry-over as kit-1008's items and selected are.
  // A getter only: the test changes OA's fields and never assigns OA, as hub.html's const allows. kit-1012
  // folds it into COMPAT or drops it.
  Object.defineProperty(window, 'OA', { get: () => OA, configurable: false });
}
