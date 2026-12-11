// kit-1011 (ruling m-20261129-230908207): hub-threads, reading and sending: the operator's threads polled and posted, a send kept pending until the server has it (H 2908-2937, 3011-3124): ported
// statement for statement from hub.html at 91c788ae by checks/gen.mjs (the ticket's records), in H's order and words.
// Nothing runs at the module's top level but its declarations.
import { T_ENCODED_MAX, T_TITLE_MAX, T_TURN_MAX, tBytes, tLanded, tlDraftKey, tLine, tOverlay, tPendId, tPendingTurn, tThread, tWire } from '../../lib/hub-threads-rules';
import { hubAddr, selectOverview, tlHash } from '../hub-shell';
import { flash, unflash } from '@shared/flash/flash';
import { $ } from '../hub-shell/panes';
import { tlDock, tlDraw } from './card';
import { lsDel, tlBytes, tlDraftSet, tlTarget } from './layer';
import { cbGrow, filesWords, putAttach, resolveAttach, sendable, takeAttach } from './compound-box';
import { hubShellState as hs } from '../hub-shell/state';
import { hubThreadsState } from './state';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;
// hub.html's TL: the view's state object (state.ts), which nothing reassigns
const TL = hubThreadsState.TL;

// A read lands only if none begun after it has landed already: a poll begun before a send can
// answer after the send's own read, and would put back the threads as they were.
export async function tlRefresh() {
  const n = ++TL.seq;
  try {
    const r = await fetch('/operator/threads', { signal: AbortSignal.timeout(10000) });
    // behind a gateway, a session that ended: load the page again, which signs in first
    if (r.status === 401) return void location.reload();
    let j = null;
    try { j = await r.json(); } catch {}
    if (n <= TL.have) return;
    if (!r.ok || !j || !Array.isArray(j.threads)) {
      // a hub served by a project on a kit from before these threads answers 404
      TL.avail = false;
      TL.why = typeof j?.error === 'string' && r.status !== 404 ? j.error : 'The hub here is served by a project on an older kit, which keeps no threads with the operator. Update that project\'s kit.';
    } else {
      TL.avail = true;
      TL.raw = j.threads.map(tThread).filter(Boolean);
      const o = j.operator;
      TL.op = o && typeof o === 'object' && typeof o.state === 'string' ? { state: o.state, can_start: o.can_start === true, box: o.box === true, session: tLine(o.session, 80) } : null;
      tlRelay();
    }
    TL.have = n;
  } catch { return; }
  tlDraw();
}
export function tlRelay() {
  TL.pend = TL.pend.filter((p: Loose) => !(p.confirmed && tLanded(TL.raw, p)));
  TL.threads = tOverlay(TL.raw, TL.pend);
}
export function tlClose() { TL.open = null; TL.draft = null; if (hs.selected === hs.OVERVIEW) hubAddr(tlHash()); tlDraw(); }
export async function tlOpen(id: Loose, go = true) {
  if (!TL.threads.some((x: Loose) => x.id === id)) await tlRefresh();
  const t = TL.threads.find((x: Loose) => x.id === id);
  if (!t) return;
  TL.draft = null;
  TL.open = id;
  TL.openAt = -1;
  if (hs.selected === hs.OVERVIEW) hubAddr(tlHash());
  // from the dock, what it is about is brought into view first
  if (go) tlTarget(t.subject)?.scrollIntoView({ block: 'nearest' });
  tlDraw();
}
export async function tlPost(action: Loose, body: Loose): Promise<Loose> {
  try {
    const r = await fetch(`/operator/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 401) { location.reload(); return { error: 'signed out' }; }
    let j = null;
    try { j = await r.json(); } catch {}
    if (!r.ok || !j) return { error: typeof j?.error === 'string' && j.error ? j.error : `the hub answered ${r.status}` };
    return { out: String(j.out ?? '') };
  } catch (e: Loose) { return { error: `could not send: ${e.message || e}` }; }
}
// One request at a time per thread, in the order pressed: a second Send on a thread still being
// started waits for the first, and by then knows the thread's name.
export function tlQueue(key: Loose, job: Loose) {
  const run = (TL.chain.get(key) ?? Promise.resolve()).then(job).finally(() => { if (TL.chain.get(key) === run) TL.chain.delete(key); });
  TL.chain.set(key, run);
  return run;
}
export let tlFresh = 0;
// kit-1450: the page's let, written through window too (hub-threads' client)
export const setTlFresh = (n: number): void => { tlFresh = n; };
export const tHad = (t: Loose, text: Loose) => t.turns.filter((u: Loose) => u.by === 'owner' && u.text === text && !u.pending).length + TL.pend.filter((x: Loose) => !x.confirmed && x.turn?.text === text && tPendId(x) === t.id).length;
// Send: the first words start the thread (its title what the pin showed, or the words themselves
// from the dock), a word on a closed thread reopens it, anything else is a turn. The box's files go
// with the words (files alone with the words "1 file dropped"), once every one has uploaded.
export function tlSend() {
  const ta = $('tl-c-text');
  const typed = ta.value.trim();
  const err = $('e-tl');
  const { why, files } = sendable($('tl-card').dataset.key);
  if (!typed && !files.length) return;
  if (why) { err.textContent = why; return; }
  const text = typed || filesWords(files.length);
  if (tBytes(text) > T_TURN_MAX) { err.textContent = `At most ${T_TURN_MAX} bytes; this is ${tBytes(text)}. Characters outside plain English take two to four each.`; return; }
  if (tBytes(JSON.stringify(text)) - 2 > T_ENCODED_MAX) { err.textContent = 'This has too many quotation marks, backslashes or control characters to keep; shorten it.'; return; }
  const key = $('tl-card').dataset.key;
  const t = TL.open ? TL.threads.find((x: Loose) => x.id === TL.open) : null;
  const draft = TL.draft;
  // a draft a refusal put back carries that refusal's key: its own send took a pending id this one doesn't share
  const was = t ? null : draft?.refused ?? null;
  const named = t && !String(t.id).startsWith('pending-');
  const p: Loose = { thread: t ? t.id : `pending-${++tlFresh}`, real: named ? t.id : null, turn: tPendingTurn(text, new Date().toISOString()), had: t ? tHad(t, text) : 0, fresh: t ? null : { title: draft?.title || tLine(text, T_TITLE_MAX), subject: draft?.subject || null }, confirmed: false };
  if (t && !named) p.firstOf = TL.pend.find((x: Loose) => x.fresh && tPendId(x) === t.id);
  const closed = t?.status === 'closed';
  // the turn is in the card at once; a new thread opens with it, under an id of the page's own
  // until the server names it
  TL.pend.push(p);
  err.textContent = '';
  unflash(`op-thread:${p.thread}`);
  if (was) unflash(was);
  lsDel(tlDraftKey(key));
  ta.value = '';
  cbGrow(ta);
  const taken = files.length ? takeAttach(key) : null;
  tlBytes();
  if (!t) { TL.draft = null; TL.open = p.thread; TL.openAt = TL.seq; }
  tlRelay();
  tlDraw();
  tlQueue(p.thread, async () => {
    const id = p.real ?? p.firstOf?.real ?? null;
    let r;
    // the first words were refused, so there is no thread to say this into
    if (id && id !== p.thread) unflash(`op-thread:${id}`);
    if (!id && p.firstOf) r = { error: "the thread wasn't started (its first words weren't saved), so this wasn't sent either" };
    else {
      if (id) p.real = id;
      const with_ = files.length ? { files } : {};
      // a reopen keeps no files: the thread is reopened, then the words and files are said into it
      if (id && closed && files.length) { r = await tlPost('thread-reopen', { id }); if (!r.error) r = await tlPost('thread-say', { id, text, files }); }
      else r = await tlPost(id ? (closed ? 'thread-reopen' : 'thread-say') : 'thread-new', id ? { id, text, ...with_ } : { title: p.fresh.title, subject: tWire(p.fresh.subject), text, ...with_ });
    }
    if (r.error) {
      TL.pend = TL.pend.filter((x: Loose) => x !== p);
      // a first send's card was its own: what was added there goes back to the draft it came from
      if (!t) resolveAttach(p.thread, key);
      const fk = `op-thread:${id ?? p.thread}`;
      // the draft this refusal puts back (now, or on Open) holds its key, so the draft's next send clears it
      const back = draft ?? { subject: null, title: '' };
      if (!t) back.refused = fk;
      if (!t && TL.open === p.thread) { TL.open = null; TL.draft = draft ? back : null; }
      tlRelay();
      tlDraw();
      const box = $('tl-c-text');
      // after the words an earlier refusal put back, never over them; the files back in the box, ahead of any added since
      if (box && typed) { box.value = box.value.trim() ? `${box.value}\n${typed}` : typed; tlDraftSet($('tl-card').dataset.key, box.value); tlBytes(); cbGrow(box); }
      // the files go back to the card they were sent from, whichever card shows now
      putAttach(key, taken);
      // Open: an existing thread's card, or the draft card (the new-thread button's own steps) holding the words, its box focused
      const run = () => {
        if (hs.selected !== hs.OVERVIEW) selectOverview();
        if (t) return tlOpen(id ?? t.id);
        $('tl-panel').hidden = true; $('tl-pill').setAttribute('aria-expanded', 'false');
        TL.open = null; TL.draft = back; tlDraw();
        $('tl-c-text')?.focus();
      };
      flash({ key: fk, tone: 'error', text: `Not sent: ${r.error}`, action: { label: 'Open', run } });
      return;
    }
    unflash(`op-thread:${id ?? p.thread}`);
    if (was) unflash(was);
    // the first line of the command's output is the thread's id; the second says whether the
    // operator's session took it, or why it was only recorded
    const [first, second = ''] = r.out.split('\n');
    p.confirmed = true;
    if (!p.real) p.real = first.trim();
    // a first send's card: its pills, added while it was on its way, go with the thread it started
    if (!t) resolveAttach(p.thread, p.real);
    TL.said[p.real] = /^sent to the operator's pane/.test(second) ? true : tLine(second, 300);
    if (TL.open === p.thread && p.real !== p.thread) TL.open = p.real;
    // drawn under its real name at once: a row or a pin pressed before the next read opens it
    tlRelay();
    tlDraw();
    await tlRefresh();
  });
}
// Close and Reopen: one request at a time, as a send is.
export function tlAct(action: Loose, id: Loose) {
  const t = TL.threads.find((x: Loose) => x.id === id);
  const status = action === 'thread-close' ? 'closed' : 'open';
  if (!t || t.pending || TL.pend.some((x: Loose) => !x.confirmed && x.thread === id && x.status === status)) return;
  const p: Loose = { thread: id, real: id, status, confirmed: false };
  const wasOpen = TL.open;
  TL.pend.push(p);
  unflash(`op-thread:${id}`);
  if (status === 'closed') TL.open = null;
  tlRelay();
  tlDraw();
  tlQueue(id, async () => {
    const r = await tlPost(action, { id });
    if (r.error) {
      TL.pend = TL.pend.filter((x: Loose) => x !== p); if (status === 'closed') TL.open = wasOpen; tlRelay(); tlDraw();
      flash({ key: `op-thread:${id}`, tone: 'error', text: `Not saved: ${r.error}`, action: { label: 'Open', run: () => { if (hs.selected !== hs.OVERVIEW) selectOverview(); return tlOpen(id); } } });
      return;
    }
    unflash(`op-thread:${id}`);
    p.confirmed = true;
    await tlRefresh();
  });
}
// The dock's own button: the laptop's operator, started (never a second one: the kit checks).
export async function tlStartOperator(b: Loose) {
  b.disabled = true;
  unflash('op-thread:start');
  const r = await tlPost('start', {});
  TL.opNote = '';
  if (r.error) {
    b.disabled = false;
    flash({ key: 'op-thread:start', tone: 'error', text: `Not started: ${r.error}`, action: { label: 'Open', run: () => {
      if (hs.selected !== hs.OVERVIEW) selectOverview();
      $('tl-panel').hidden = false; $('tl-pill').setAttribute('aria-expanded', 'true'); tlDock();
    } } });
  }
  await tlRefresh();
  tlDock();
}
