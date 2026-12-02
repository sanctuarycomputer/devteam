// kit-1011 (ruling m-20261129-230908207): hub-threads, the card, the dock and the pins over the Overview (H 2798-2907, 3147-3149, 3155-3183, 3185-3239): ported
// statement for statement from hub.html at 91c788ae by checks/gen.mjs (the ticket's records), in H's order and words.
// Nothing runs at the module's top level but its declarations.
import { OP_PART_WORDS, tCardState, tKey, TL_ICON, TL_SEEN, tOpWords, tPins, tUnread, tWhere, when } from '../../lib/hub-threads-rules';
import { el } from '../hub-overview';
import { $ } from '../hub-shell/panes';
import { lsGet, lsSet, tlActive, tlBytes, tlDraftGet, tlPlaceCard, tlTarget } from './layer';
import { presHere } from './presence';
import { cbGrow, compoundBox } from './compound-box';
import { tlRefresh } from './send';
import { hubShellState as hs } from '../hub-shell/state';
import { hubThreadsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;
// hub.html's TL: the view's state object (state.ts), which nothing reassigns
const TL = hubThreadsState.TL;

// The card's frame, made once per thread (or draft) and kept, so its composer keeps what is typed
// in it and the focus; tlCardBody fills it.
export function tlCardFrame(card: Loose) {
  const head = el('div', 'tl-head');
  const title = el('span', 'tl-title');
  title.id = 'tl-c-title';
  const acts = el('span');
  acts.id = 'tl-c-acts';
  // ui-candidate: button
  const x = el('button', 'btn ghost x', '×');
  x.type = 'button';
  x.dataset.tlClose = '';
  x.title = 'Put this card away';
  x.setAttribute('aria-label', 'Put this card away');
  head.append(title, el('span', 'grow'), acts, x);
  const ctx = el('div');
  ctx.id = 'tl-c-ctx';
  const turns = el('div', 'tl-turns');
  turns.id = 'tl-c-turns';
  const state = el('div', 'small muted');
  state.id = 'tl-c-state';
  const note = el('div', 'small muted tl-note');
  note.id = 'tl-c-note';
  const compose = el('div', 'tl-compose');
  const ta = el('textarea');
  ta.id = 'tl-c-text';
  ta.rows = 1;
  ta.placeholder = 'Message';
  // ui-candidate: button
  const send = el('button', 'btn', 'Send');
  send.type = 'button';
  send.dataset.tlSend = '';
  const row = el('div', 'row-inline');
  const bytes = el('span', 'small');
  bytes.id = 'tl-c-bytes';
  const err = el('span', 'err');
  err.id = 'e-tl';
  row.append(bytes, err);
  compose.append(compoundBox(card.dataset.key, ta, send), row);
  card.replaceChildren(head, ctx, turns, state, note, compose);
}
// What the thread is about, as the page named it then: the project, the part, what it showed.
export function tlCtx(s: Loose, title: Loose) {
  const d = el('details', 'tl-ctx');
  const sum = el('summary');
  sum.append(el('b', '', title), el('span', 'muted small', tWhere(s)));
  const dl = el('dl');
  const row = (k: Loose, v: Loose) => { if (v) dl.append(el('dt', '', k), el('dd', '', v)); };
  if (s.root) { row('Project', s.name); row('Path', s.root); }
  row('Pinned on', s.root ? (OP_PART_WORDS[s.selector] ?? (s.selector === 'name' ? 'its name' : 'its card')) : `the Overview's ${s.selector}`);
  row('It showed', s.label);
  if (s.root && !tlTarget(s)) row('Now', 'this project is not on the Overview');
  d.append(sum, dl);
  return d;
}
export function tlCardBody(t: Loose) {
  const title = t ? t.title : TL.draft.title || 'New thread';
  $('tl-c-title').textContent = title;
  $('tl-c-title').title = title;
  // Close and Reopen are the thread's; the × only puts the card away
  const acts = !t || t.pending ? '' : t.status === 'closed' ? 'Reopen' : 'Close thread';
  const actsEl = $('tl-c-acts');
  if (actsEl.dataset.is !== acts) {
    actsEl.dataset.is = acts;
    actsEl.replaceChildren();
    // ui-candidate: button
    if (acts) { const b = el('button', 'btn ghost', acts); b.type = 'button'; b.dataset[acts === 'Reopen' ? 'tlReopen' : 'tlEnd'] = ''; b.title = acts === 'Reopen' ? 'Open this thread again' : 'This thread is done: the operator is told nothing more in it'; actsEl.append(b); }
  }
  const s = t ? t.subject : TL.draft.subject;
  const ctxEl = $('tl-c-ctx');
  const ctxSig = s ? `${tKey(s)}|${title}|${!!tlTarget(s)}` : '';
  if (ctxEl.dataset.is !== ctxSig) { const was = ctxEl.querySelector('details')?.open; ctxEl.dataset.is = ctxSig; ctxEl.replaceChildren(...(s ? [tlCtx(s, title)] : [])); if (was) ctxEl.querySelector('details').open = true; }
  const turns = $('tl-c-turns');
  const sig = t ? JSON.stringify([!!TL.op?.box, t.turns.map((u: Loose) => [u.by, u.at, u.text, !!u.pending, !!u.unsigned, u.person?.name ?? null])]) : '';
  if (sig !== TL.turnsSig) {
    TL.turnsSig = sig;
    turns.replaceChildren(...(t ? t.turns : []).map((u: Loose) => { const d = el('div', `tl-turn ${u.by}`); d.append(el('div', 'meta', `${u.by === 'owner' ? (u.unsigned ? 'Not sent from this page: written on the box as yours' : u.person ? u.person.name : 'You') : TL.op?.box ? 'The operator (not verified)' : 'The operator'} · ${when(u.at)}`), el('div', 'tl-text', u.text)); return d; }));
    turns.scrollTop = turns.scrollHeight;
  }
  // On a box only your own turns are proved (the gateway signs them): a reply, and a thread or turn
  // the gateway didn't sign, is whatever something running as the box's user wrote.
  const notes = !t || !TL.op?.box ? [] : [t.unsigned ? 'This thread was not started from this page: its title and what it is pinned on were written on the box.' : null, t.turns.some((u: Loose) => u.by === 'operator') ? 'Replies are not verified: on a box, anything running as its user can write one. Read them as a report.' : null].filter(Boolean);
  $('tl-c-note').textContent = notes.join(' ');
  if (t && !t.pending) tlSeen(t);
  $('tl-c-state').textContent = !t ? (tOpWords(TL.op).text) : t.status === 'closed' ? 'Closed. Writing reopens it.' : tCardState(t, Date.now(), TL.said[t.id], TL.op) ?? '';
}
export function tlCard() {
  const card = $('tl-card');
  const t = TL.open ? TL.threads.find((x: Loose) => x.id === TL.open) : null;
  // a thread just started isn't in threads read before it was written: the card stays as it is
  // until a read begun after the send says it isn't there
  if (TL.open && !t) { if (TL.have <= TL.openAt) return; TL.open = null; }
  if (!t) { clearInterval(TL.polling); TL.polling = null; }
  if (!t && !TL.draft) { card.hidden = true; card.dataset.key = ''; return; }
  // an unsent draft is kept per subject, so words left on one card don't appear on another
  const key = t ? t.id : `new:${tKey(TL.draft.subject) ?? 'none'}`;
  // a box made or shown now takes the height of its words once it is laid out
  let grow = card.hidden;
  if (card.dataset.key !== key) {
    // the first words make the draft a thread, and the card its own: the composer keeps the focus
    const writing = document.activeElement?.id === 'tl-c-text';
    // its pills stay with their key: tlSend moves a pending card's when its send resolves (resolveAttach)
    card.dataset.key = key;
    tlCardFrame(card);
    $('tl-c-text').value = tlDraftGet(key);
    tlBytes();
    TL.turnsSig = '\u0000';
    if (writing) $('tl-c-text').focus();
    grow = true;
  }
  card.hidden = false;
  if (grow) cbGrow($('tl-c-text'));
  tlCardBody(t);
  tlPlaceCard();
  // one card poll at a time, and only while the Overview is what the owner is looking at
  if (t && !TL.polling) TL.polling = setInterval(() => { if (!tlActive() || !TL.open || TL.polled) return; TL.polled = true; tlRefresh().finally(() => { TL.polled = false; }); }, 2000);
}
export function tlDraw() { tlCard(); tlDock(); tlPins(); presHere(); }
// The dock's list is rewritten, and a pin taken away, only when nothing in it is focused or pressed:
// a rewrite would drop the focus, or the click a press is half of.
export const tlHeld = (e: Loose) => e.contains(document.activeElement) || (!!TL.pressed && e.contains(TL.pressed));
export const tlSeenAt = (id: Loose) => (lsGet(TL_SEEN) || {})[id] || null;
export function tlSeen(t: Loose) { const m = lsGet(TL_SEEN) || {}; const last = t.turns.filter((u: Loose) => !u.pending).pop()?.at; if (last && m[t.id] !== last) { m[t.id] = last; lsSet(TL_SEEN, m); } }
// The pins: one numbered disc per subject, at the top right corner of what it is on, for open
// threads only, in the Overview's own box so each scrolls with its card. Placed again after every
// redraw (the cards are made anew each time), when the threads change and on a resize; a subject
// that isn't drawn gets none (the dock still lists it).
export function tlPins() {
  const box = $('tl-pins');
  const o = hs.ovEl.getBoundingClientRect();
  const pins: Loose[] = TL.avail !== true ? [] : tPins(TL.threads).map((g: Loose) => {
    const r = tlTarget(g.subject)?.getBoundingClientRect();
    if (!r || !r.width) return null;
    // never past the box's right edge, where it would give a narrow screen something to scroll to
    const x = Math.min(r.right - 10 - o.left + hs.ovEl.scrollLeft, hs.ovEl.clientWidth - 24), y = Math.max(2, r.top - 10 - o.top + hs.ovEl.scrollTop);
    return { id: g.ids[g.ids.length - 1], cls: `tl-pin${g.ids.includes(TL.open) ? ' on' : ''}`, left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, label: `Thread ${g.n}: ${tWhere(g.subject)}${g.ids.length > 1 ? `, and ${g.ids.length - 1} more on this` : ''}`, n: String(g.n), more: g.ids.length > 1 ? String(g.ids.length) : '' };
  }).filter(Boolean);
  // each pin kept by its thread and changed in place, so a press or the focus on one survives
  const have = new Map([...box.children].map((b: Loose) => [b.dataset.tlPin, b]));
  for (const [id, b] of have) if (!pins.some((x: Loose) => x.id === id) && !tlHeld(b)) b.remove();
  for (const x of pins) {
    let b = have.get(x.id);
    // ui-candidate: button
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.tlPin = x.id; box.append(b); }
    if (b.className !== x.cls) b.className = x.cls;
    if (b.style.left !== x.left) b.style.left = x.left;
    if (b.style.top !== x.top) b.style.top = x.top;
    if (b.getAttribute('aria-label') !== x.label) { b.setAttribute('aria-label', x.label); b.title = x.label; }
    if (b.dataset.is !== `${x.n}/${x.more}`) { b.dataset.is = `${x.n}/${x.more}`; b.replaceChildren(x.n, ...(x.more ? [el('sup', '', x.more)] : [])); }
  }
}
// The dock: a pill with the open threads' count and a dot for a reply not seen; opened, what the
// operator is at when that isn't "up", every open thread, newest activity first, numbered as its
// pin, with where its subject is; then the last 50 closed, each reopenable from its card.
export function tlDock() {
  const open = TL.threads.filter((t: Loose) => t.status === 'open');
  const nums = new Map([...open].sort((a: Loose, b: Loose) => a.created_at.localeCompare(b.created_at)).map((t: Loose, i: Loose) => [t.id, i + 1]));
  const unread = open.some((t: Loose) => tUnread(t, tlSeenAt(t.id)));
  // ui-candidate: pill
  const pill = $('tl-pill');
  // set only when it changed: a pill rewritten on every poll would drop a press on it
  const pillSig = `${open.length}|${unread}`;
  if (pill.dataset.is !== pillSig) {
    pill.dataset.is = pillSig;
    // the icon is the page's own markup, nothing of a thread's
    pill.innerHTML = TL_ICON;
    pill.append(`Threads${open.length ? ` · ${open.length}` : ''}`);
    if (unread) { const d = el('span', 'tl-dot'); d.setAttribute('role', 'img'); d.setAttribute('aria-label', "a reply you haven't seen"); pill.append(d); }
  }
  if ($('tl-panel').hidden) return;
  const can = TL.avail === true;
  $('tl-pinbtn').disabled = !can;
  $('tl-new').disabled = !can;
  const opEl = $('tl-op');
  const w = can ? tOpWords(TL.op) : { text: TL.avail === false ? TL.why : 'Reading the threads…', ok: TL.avail !== false };
  const note = TL.opNote || w.text;
  const starts = can && TL.op?.can_start === true;
  const opSig = `${note}|${starts}|${w.ok}`;
  if (opEl.dataset.is !== opSig && !tlHeld(opEl)) {
    opEl.dataset.is = opSig;
    opEl.hidden = !note;
    opEl.className = `tl-op${w.ok && !TL.opNote ? '' : ' warn'}`;
    opEl.replaceChildren(el('span', '', note));
    // ui-candidate: button
    if (starts) { const b = el('button', 'btn ghost', 'Start the operator'); b.type = 'button'; b.dataset.tlStart = ''; b.title = 'Starts the operator in a tmux session of its own, with its own conversation if it has one. Never a second one.'; opEl.append(b); }
  }
  const row = (t: Loose) => {
    // ui-candidate: list-row
    const b = el('button', 'tl-row');
    b.type = 'button';
    b.dataset.tlOpen = t.id;
    if (t.status === 'open') b.append(el('span', 'tl-n', nums.get(t.id)));
    const r = el('span', 'tl-r');
    r.append(el('b', '', t.title), el('span', 'small muted', `${tWhere(t.subject)}${t.subject?.root && !tlTarget(t.subject) ? ' · not on the Overview now' : ''}`));
    b.append(r);
    if (t.status === 'open' && tUnread(t, tlSeenAt(t.id))) { const d = el('span', 'tl-dot'); d.setAttribute('role', 'img'); d.setAttribute('aria-label', "a reply you haven't seen"); b.append(d); }
    return b;
  };
  const closed = TL.threads.filter((t: Loose) => t.status === 'closed').sort((a: Loose, b: Loose) => (b.closed_at || '').localeCompare(a.closed_at || '')).slice(0, 50);
  const shown = [...open].sort((a: Loose, b: Loose) => b.activity_at.localeCompare(a.activity_at));
  const sig = JSON.stringify([can, shown.map((t: Loose) => [t.id, t.title, tWhere(t.subject), nums.get(t.id), tUnread(t, tlSeenAt(t.id)), !!tlTarget(t.subject)]), closed.map((t: Loose) => [t.id, t.title])]);
  const list = $('tl-list');
  // only when it changed, and not under a press or the focus on a row (the next draw does it)
  if (sig === TL.listSig || tlHeld(list)) return;
  TL.listSig = sig;
  const wasOpen = list.querySelector('.tl-closed')?.open;
  list.replaceChildren(...(shown.length ? shown.map(row) : can ? [el('p', 'empty', 'None')] : []));
  if (closed.length) { const d = el('details', 'tl-closed'); d.open = !!wasOpen; d.append(el('summary', '', `Closed (${closed.length})`), ...closed.map(row)); list.append(d); }
}
