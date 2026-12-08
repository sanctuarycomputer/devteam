// kit-1005: thread's rules (index.html's thread lines): the declarations that call nothing outside this module but
// the browser and read only state objects' names, so they import nothing (APPS.md: src/lib/ touches no DOM at import;
// a DOM read runs inside a function). Each state object is a binding views/thread/wire.ts sets once
// (wireThreadRules; kit-1003's pattern). kit-1003's ported case slices askEscCancels from here (ruling
// m-20261128-085239616-supervisor).
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

// the bindings wireThreadRules sets: each starts as nothing, so a call before the wiring fails as a stub's does
let threadState: Loose = {}, threadsPanelState: Loose = {}, viewerState: Loose = {};
const WIRED = new Set(['threadState', 'threadsPanelState', 'viewerState']);
// each own key of w that names a binding sets it (even to undefined); any other key throws
export function wireThreadRules(w: { [k: string]: Loose }) {
  for (const k of Object.keys(w)) if (!WIRED.has(k)) throw new Error(`thread: ${k} is not a wire key`);
  if (Object.hasOwn(w, 'threadState')) threadState = w.threadState;
  if (Object.hasOwn(w, 'threadsPanelState')) threadsPanelState = w.threadsPanelState;
  if (Object.hasOwn(w, 'viewerState')) viewerState = w.viewerState;
}

// The draft is kept in this browser, as review drafts are, so a reload or another card keeps it: per
// thread, and for a thread not yet started per subject, let go after 7 days.
export const tlDraftKey = (key: Loose) => `devteam.thread.draft.${key}`;
export const ASK_DRAWN = new WeakMap();
// how long "Sent to the supervisor's terminal" stays where the card was
export const ASK_NOTE_MS = 20000;
export const askShown = () => (threadState.ASK.q && threadState.ASK.q.digest !== threadState.ASK.sent ? threadState.ASK.q : null);
export const askArmed = () => Date.now() - threadState.ASK.since >= threadState.ASK_ARM_MS;
// Esc cancels this menu: kit-241's paneEscCancels (devteam.mjs) exactly, so the button shows only where the server sends the key
export const askEscCancels = (hint: Loose) => { const h = String(hint ?? ''); return /\bEsc to cancel\b/i.test(h) && !/\bEsc to (?:exit|quit)\b/i.test(h); };
// The panel's list and tabs are rewritten on a refresh, and a pin taken away, only when nothing in them is focused or pressed:
// a rewrite would drop the focus, or the click a press is half of.
export const tlHeld = (el: Loose) => el.contains(document.activeElement) || (!!threadsPanelState.TL.pressed && el.contains(threadsPanelState.TL.pressed));
// When the owner last looked at each thread, in this browser only. The card still marks it (tlSeen); nothing
// reads it for the list, whose marks follow the server's rule (kit-89 spec §2.3).
export const TL_SEEN = 'devteam.thread.seen';
// Each pin kept by its thread and changed in place, never taken out and put back, so a press or the
// focus on one survives; one gone stays while held says so (pressed or focused: the next draw takes it).
export function tlPinsInto(box: Loose, pins: Loose, held: Loose) {
  const have = new Map([...box.children].map((b: Loose) => [b.dataset.tlPin, b]));
  for (const [id, b] of have) if (!pins.some((x: Loose) => x.id === id) && !held(b)) b.remove();
  for (const x of pins) {
    let b = have.get(x.id);
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.tlPin = x.id; box.append(b); }
    if (b.className !== x.cls) b.className = x.cls;
    if (b.style.left !== x.left) b.style.left = x.left;
    if (b.style.top !== x.top) b.style.top = x.top;
    if (b.getAttribute('aria-label') !== x.label) b.setAttribute('aria-label', x.label);
    if (b.innerHTML !== x.html) b.innerHTML = x.html;
  }
}
// Before resolving, by either button: a question asked in the thread and still open stays in the Inbox (§10).
// Round 14 (AB F2, F3): a question that isn't open, as it is listed: a detail question's answer now (its
// latest word, detail_outcome.fresh, never the first answer it replaced), and one closed unanswered said
// so (closed unanswered, or set aside), never a bare "Done:"
// Round 15 (AD3): "picked" is only for the owner's own pick; other words are theirs as said, with the
// supervisor's reading said to be its own. (AD5) a reading that waits for their Confirm says so first.
export const qOwnPick = (a: Loose) => !(a.detail && a.status === 'answered') || (a.detail_outcome ? !!a.detail_outcome.picked : !a.said);
export const qNowAnswer = (a: Loose) => { const o = a.detail_outcome ?? {}, now = (a.detail && a.status === 'answered' ? o.fresh ?? a.said : null) ?? a.answer; return qOwnPick(a) ? now : `You said: “${now ?? ''}”${!o.pick ? '' : o.pick_owner ? `. Your pick: ${o.pick}` : `. The supervisor read it as ${o.pick}`}`; };
export const qConfirmWords = (a: Loose) => `Confirm or change: ${[...new Set(a.detail_outcome.proposed.map((p: Loose) => p.pick))].join(' or ')}, as the supervisor reads your words`;
export const detailWaits = (d: Loose) => (d?.ooda?.answered || []).filter((q: Loose) => q.detail_outcome?.proposed?.length);
// round 17: answered detail questions closed with nothing changed, quiet rows until the owner's OK: in no count
const qShut = (c: Loose) => c.answers.map((w: Loose) => `“${w}”`).join(', ');
export const qNothing = (a: Loose, all = false) => (a.detail_outcome?.closed ?? []).filter((c: Loose) => !c.ok || (all && c.act === a.detail_outcome.act)).map((c: Loose) => `Nothing changed for ${qShut(c)}: ${c.why}`).join('; ');
export const detailQuiet = (d: Loose) => (d?.ooda?.answered || []).filter((q: Loose) => !q.detail_outcome?.proposed?.length && qNothing(q));
export const qDoneWords = (a: Loose) => (a.detail_closed ? (a.detail_closed.from === 'parked' ? (a.detail_closed.let_go ? 'Set aside: its goal was let go' : 'Set aside while its goal is parked') : `Closed unanswered: went with ${a.detail_closed.went_with ?? a.recommendation ?? ''}`) : a.status === 'withdrawn' ? 'Withdrawn' : a.detail_outcome?.proposed?.length ? qConfirmWords(a) : `${qOwnPick(a) ? 'Done: ' : ''}${qNowAnswer(a) ?? ''}${qNothing(a, true) ? `. ${qNothing(a, true)}` : ''}`);
// the questions asked here still open in the Inbox: gone(q) is one the page lists as no longer open (a detail
// question closed unanswered stays open in the thread's read, but has left the Inbox: AB F2)
export const tlOpenWarn = (t: Loose, gone: (q: Loose) => boolean) => { const n = t.questions.filter((q: Loose) => q.status === 'open' && !gone(q)).length; return n ? `<div class="small err">${n} question${n > 1 ? 's' : ''} asked here ${n > 1 ? 'are' : 'is'} still open; ${n > 1 ? 'they stay' : 'it stays'} in the Inbox.</div>` : ''; };
// An id for one real pointer event, the newest 20 kept: only a reply to one of these is a hit.
export function tsMint(x: Loose, y: Loose) { const id = `h${++viewerState.TS.seq}`; viewerState.TS.minted.set(id, { x, y }); if (viewerState.TS.minted.size > 20) viewerState.TS.minted.delete(viewerState.TS.minted.keys().next().value); return id; }
// An anchor the lens gave for a point, only when its box holds that point (a few pixels' slack for
// rounding): the page says where its element is, and a page that names something elsewhere is not
// believed about what is under the owner's pointer. An anchor without a rect is never held: the
// lens always gives one, so one without is a page's say-so about nowhere.
export const tsHolds = (a: Loose, at: Loose) => !!(a?.rect && at) && at.x >= a.rect.x - 4 && at.x <= a.rect.x + a.rect.w + 4 && at.y >= a.rect.y - 4 && at.y <= a.rect.y + a.rect.h + 4;
// The outcome as the server takes it (lineOk: one line, at most 300 bytes): newlines to one space, trimmed, then cut
// to 300 bytes of UTF-8 at a letter's boundary, so a multi-byte outcome under maxlength is never refused.
export function cutOutcome(s: Loose) {
  const enc = new TextEncoder();
  let n = 0, out = '';
  for (const c of String(s ?? '').replace(/[\r\n]+/g, ' ').trim()) {
    n += enc.encode(c).length;
    if (n > 300) break;
    out += c;
  }
  return out.trim();
}
